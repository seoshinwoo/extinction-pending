import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export type HazardKind = "lava";
export type HazardSource =
  | "volcano-baked"
  | "volcano-flow"
  | "volcano-eruption";

export type HazardShape =
  | {
      type: "sphere";
      center: Vector3;
      radius: number;
    }
  | {
      type: "capsule";
      start: Vector3;
      end: Vector3;
      radius: number;
    }
  | {
      type: "triangle-soup";
      /** Flattened world-space triangle vertices: xyz, xyz, xyz. */
      positions: Float32Array;
      thickness: number;
    };

export interface HazardDefinition {
  kind: HazardKind;
  source: HazardSource;
  shape: HazardShape;
  enabled?: boolean;
}

export interface HazardContact {
  hazardId: number;
  kind: HazardKind;
  source: HazardSource;
  point: Vector3;
}

export interface HazardProbeSphere {
  center: Vector3;
  radius: number;
}

interface HazardBounds {
  minimumX: number;
  maximumX: number;
  minimumY: number;
  maximumY: number;
  minimumZ: number;
  maximumZ: number;
}

/**
 * Contact-only environmental hazards. Unlike CollisionWorld, this never moves
 * the player, so later gameplay can decide what touching lava should do.
 */
export class HazardWorld {
  private readonly hazards = new Map<number, HazardDefinition>();
  private readonly hazardBounds = new Map<number, HazardBounds>();
  private nextId = 1;

  add(definition: HazardDefinition): number {
    const id = this.nextId;
    this.nextId += 1;
    this.hazards.set(id, definition);
    this.hazardBounds.set(id, getHazardBounds(definition.shape));
    return id;
  }

  update(id: number, definition: HazardDefinition): void {
    if (this.hazards.has(id)) {
      this.hazards.set(id, definition);
      this.hazardBounds.set(id, getHazardBounds(definition.shape));
    }
  }

  remove(id: number): void {
    this.hazards.delete(id);
    this.hazardBounds.delete(id);
  }

  queryCapsule(
    feetPosition: Vector3,
    radius: number,
    height: number,
  ): readonly HazardContact[] {
    const contacts: HazardContact[] = [];
    const capsuleBottom = feetPosition.y + Math.min(radius, height / 2);
    const capsuleTop = feetPosition.y + Math.max(radius, height - radius);
    const playerStart = new Vector3(
      feetPosition.x,
      capsuleBottom,
      feetPosition.z,
    );
    const playerEnd = new Vector3(
      feetPosition.x,
      capsuleTop,
      feetPosition.z,
    );

    for (const [hazardId, definition] of this.hazards) {
      if (definition.enabled === false) {
        continue;
      }
      const bounds = this.hazardBounds.get(hazardId);
      if (
        bounds &&
        !capsuleIntersectsBounds(
          feetPosition,
          radius,
          height,
          bounds,
        )
      ) {
        continue;
      }

      const point = getContactPoint(
        playerStart,
        playerEnd,
        feetPosition.y,
        feetPosition.y + height,
        radius,
        definition.shape,
      );
      if (point) {
        contacts.push({
          hazardId,
          kind: definition.kind,
          source: definition.source,
          point,
        });
      }
    }

    return contacts;
  }

  querySpheres(
    spheres: readonly HazardProbeSphere[],
  ): readonly HazardContact[] {
    const contacts: HazardContact[] = [];

    for (const [hazardId, definition] of this.hazards) {
      if (definition.enabled === false) {
        continue;
      }
      const bounds = this.hazardBounds.get(hazardId);

      for (const sphere of spheres) {
        if (
          bounds &&
          !sphereIntersectsBounds(sphere.center, sphere.radius, bounds)
        ) {
          continue;
        }

        const point = getContactPoint(
          sphere.center,
          sphere.center,
          sphere.center.y - sphere.radius,
          sphere.center.y + sphere.radius,
          sphere.radius,
          definition.shape,
        );
        if (!point) {
          continue;
        }

        contacts.push({
          hazardId,
          kind: definition.kind,
          source: definition.source,
          point,
        });
        break;
      }
    }

    return contacts;
  }
}

function getHazardBounds(shape: HazardShape): HazardBounds {
  if (shape.type === "sphere") {
    return {
      minimumX: shape.center.x - shape.radius,
      maximumX: shape.center.x + shape.radius,
      minimumY: shape.center.y - shape.radius,
      maximumY: shape.center.y + shape.radius,
      minimumZ: shape.center.z - shape.radius,
      maximumZ: shape.center.z + shape.radius,
    };
  }

  if (shape.type === "capsule") {
    return {
      minimumX: Math.min(shape.start.x, shape.end.x) - shape.radius,
      maximumX: Math.max(shape.start.x, shape.end.x) + shape.radius,
      minimumY: Math.min(shape.start.y, shape.end.y) - shape.radius,
      maximumY: Math.max(shape.start.y, shape.end.y) + shape.radius,
      minimumZ: Math.min(shape.start.z, shape.end.z) - shape.radius,
      maximumZ: Math.max(shape.start.z, shape.end.z) + shape.radius,
    };
  }

  let minimumX = Number.POSITIVE_INFINITY;
  let maximumX = Number.NEGATIVE_INFINITY;
  let minimumY = Number.POSITIVE_INFINITY;
  let maximumY = Number.NEGATIVE_INFINITY;
  let minimumZ = Number.POSITIVE_INFINITY;
  let maximumZ = Number.NEGATIVE_INFINITY;
  for (let offset = 0; offset + 2 < shape.positions.length; offset += 3) {
    minimumX = Math.min(minimumX, shape.positions[offset]);
    maximumX = Math.max(maximumX, shape.positions[offset]);
    minimumY = Math.min(minimumY, shape.positions[offset + 1]);
    maximumY = Math.max(maximumY, shape.positions[offset + 1]);
    minimumZ = Math.min(minimumZ, shape.positions[offset + 2]);
    maximumZ = Math.max(maximumZ, shape.positions[offset + 2]);
  }

  return {
    minimumX: minimumX - shape.thickness,
    maximumX: maximumX + shape.thickness,
    minimumY: minimumY - shape.thickness,
    maximumY: maximumY + shape.thickness,
    minimumZ: minimumZ - shape.thickness,
    maximumZ: maximumZ + shape.thickness,
  };
}

function capsuleIntersectsBounds(
  feetPosition: Readonly<Vector3>,
  radius: number,
  height: number,
  bounds: HazardBounds,
): boolean {
  return !(
    feetPosition.x + radius < bounds.minimumX ||
    feetPosition.x - radius > bounds.maximumX ||
    feetPosition.y + height < bounds.minimumY ||
    feetPosition.y > bounds.maximumY ||
    feetPosition.z + radius < bounds.minimumZ ||
    feetPosition.z - radius > bounds.maximumZ
  );
}

function sphereIntersectsBounds(
  center: Readonly<Vector3>,
  radius: number,
  bounds: HazardBounds,
): boolean {
  return !(
    center.x + radius < bounds.minimumX ||
    center.x - radius > bounds.maximumX ||
    center.y + radius < bounds.minimumY ||
    center.y - radius > bounds.maximumY ||
    center.z + radius < bounds.minimumZ ||
    center.z - radius > bounds.maximumZ
  );
}

function getContactPoint(
  playerStart: Vector3,
  playerEnd: Vector3,
  playerMinY: number,
  playerMaxY: number,
  playerRadius: number,
  shape: HazardShape,
): Vector3 | undefined {
  if (shape.type === "sphere") {
    const closest = closestPointOnSegment(shape.center, playerStart, playerEnd);
    const combinedRadius = playerRadius + shape.radius;
    return Vector3.DistanceSquared(closest, shape.center) <=
      combinedRadius * combinedRadius
      ? shape.center.clone()
      : undefined;
  }

  if (shape.type === "capsule") {
    const closest = closestPointsBetweenSegments(
      playerStart,
      playerEnd,
      shape.start,
      shape.end,
    );
    const combinedRadius = playerRadius + shape.radius;
    return closest.distanceSquared <= combinedRadius * combinedRadius
      ? closest.second
      : undefined;
  }

  const positions = shape.positions;
  const horizontalRadius = playerRadius + shape.thickness;
  const maximumHorizontalDistanceSquared = horizontalRadius * horizontalRadius;

  for (let offset = 0; offset + 8 < positions.length; offset += 9) {
    const minimumX = Math.min(
      positions[offset],
      positions[offset + 3],
      positions[offset + 6],
    );
    const maximumX = Math.max(
      positions[offset],
      positions[offset + 3],
      positions[offset + 6],
    );
    const minimumZ = Math.min(
      positions[offset + 2],
      positions[offset + 5],
      positions[offset + 8],
    );
    const maximumZ = Math.max(
      positions[offset + 2],
      positions[offset + 5],
      positions[offset + 8],
    );
    if (
      playerStart.x < minimumX - horizontalRadius ||
      playerStart.x > maximumX + horizontalRadius ||
      playerStart.z < minimumZ - horizontalRadius ||
      playerStart.z > maximumZ + horizontalRadius
    ) {
      continue;
    }

    const closest = closestPointOnTriangleXZ(
      playerStart.x,
      playerStart.z,
      positions,
      offset,
    );
    if (closest.distanceSquared > maximumHorizontalDistanceSquared) {
      continue;
    }

    const contactY =
      positions[offset + 1] * closest.weightA +
      positions[offset + 4] * closest.weightB +
      positions[offset + 7] * closest.weightC;
    if (
      contactY < playerMinY - shape.thickness ||
      contactY > playerMaxY + shape.thickness
    ) {
      continue;
    }

    return new Vector3(closest.x, contactY, closest.z);
  }

  return undefined;
}

function closestPointOnSegment(
  point: Vector3,
  start: Vector3,
  end: Vector3,
): Vector3 {
  const segment = end.subtract(start);
  const lengthSquared = segment.lengthSquared();
  if (lengthSquared < 0.000001) {
    return start.clone();
  }

  const amount = Math.max(
    0,
    Math.min(1, Vector3.Dot(point.subtract(start), segment) / lengthSquared),
  );
  return start.add(segment.scale(amount));
}

function closestPointsBetweenSegments(
  firstStart: Vector3,
  firstEnd: Vector3,
  secondStart: Vector3,
  secondEnd: Vector3,
): { distanceSquared: number; first: Vector3; second: Vector3 } {
  const firstDirection = firstEnd.subtract(firstStart);
  const secondDirection = secondEnd.subtract(secondStart);
  const relativeStart = firstStart.subtract(secondStart);
  const firstLengthSquared = firstDirection.lengthSquared();
  const secondLengthSquared = secondDirection.lengthSquared();
  const directionDot = Vector3.Dot(firstDirection, secondDirection);
  const firstRelativeDot = Vector3.Dot(firstDirection, relativeStart);
  const secondRelativeDot = Vector3.Dot(secondDirection, relativeStart);
  const epsilon = 0.000001;
  let firstAmount = 0;
  let secondAmount = 0;

  if (firstLengthSquared <= epsilon && secondLengthSquared <= epsilon) {
    const first = firstStart.clone();
    const second = secondStart.clone();
    return {
      distanceSquared: Vector3.DistanceSquared(first, second),
      first,
      second,
    };
  }

  if (firstLengthSquared <= epsilon) {
    secondAmount = Math.max(
      0,
      Math.min(1, secondRelativeDot / secondLengthSquared),
    );
  } else if (secondLengthSquared <= epsilon) {
    firstAmount = Math.max(
      0,
      Math.min(1, -firstRelativeDot / firstLengthSquared),
    );
  } else {
    const denominator =
      firstLengthSquared * secondLengthSquared - directionDot * directionDot;
    if (denominator > epsilon) {
      firstAmount = Math.max(
        0,
        Math.min(
          1,
          (directionDot * secondRelativeDot -
            firstRelativeDot * secondLengthSquared) /
            denominator,
        ),
      );
    }
    secondAmount =
      (directionDot * firstAmount + secondRelativeDot) /
      secondLengthSquared;

    if (secondAmount < 0) {
      secondAmount = 0;
      firstAmount = Math.max(
        0,
        Math.min(1, -firstRelativeDot / firstLengthSquared),
      );
    } else if (secondAmount > 1) {
      secondAmount = 1;
      firstAmount = Math.max(
        0,
        Math.min(
          1,
          (directionDot - firstRelativeDot) / firstLengthSquared,
        ),
      );
    }
  }

  const first = firstStart.add(firstDirection.scale(firstAmount));
  const second = secondStart.add(secondDirection.scale(secondAmount));
  return {
    distanceSquared: Vector3.DistanceSquared(first, second),
    first,
    second,
  };
}

interface ClosestTrianglePointXZ {
  x: number;
  z: number;
  weightA: number;
  weightB: number;
  weightC: number;
  distanceSquared: number;
}

function closestPointOnTriangleXZ(
  x: number,
  z: number,
  positions: Float32Array,
  offset: number,
): ClosestTrianglePointXZ {
  const ax = positions[offset];
  const az = positions[offset + 2];
  const bx = positions[offset + 3];
  const bz = positions[offset + 5];
  const cx = positions[offset + 6];
  const cz = positions[offset + 8];
  const edgeABX = bx - ax;
  const edgeABZ = bz - az;
  const edgeACX = cx - ax;
  const edgeACZ = cz - az;
  const pointAX = x - ax;
  const pointAZ = z - az;
  const denominator = edgeABX * edgeACZ - edgeACX * edgeABZ;

  if (Math.abs(denominator) > 0.000001) {
    const weightB =
      (pointAX * edgeACZ - edgeACX * pointAZ) / denominator;
    const weightC =
      (edgeABX * pointAZ - pointAX * edgeABZ) / denominator;
    const weightA = 1 - weightB - weightC;
    if (weightA >= 0 && weightB >= 0 && weightC >= 0) {
      return {
        x,
        z,
        weightA,
        weightB,
        weightC,
        distanceSquared: 0,
      };
    }
  }

  const candidates = [
    closestPointOnSegmentXZ(x, z, ax, az, bx, bz, "ab"),
    closestPointOnSegmentXZ(x, z, bx, bz, cx, cz, "bc"),
    closestPointOnSegmentXZ(x, z, cx, cz, ax, az, "ca"),
  ];
  return candidates.reduce((closest, candidate) =>
    candidate.distanceSquared < closest.distanceSquared ? candidate : closest,
  );
}

function closestPointOnSegmentXZ(
  x: number,
  z: number,
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  edge: "ab" | "bc" | "ca",
): ClosestTrianglePointXZ {
  const deltaX = endX - startX;
  const deltaZ = endZ - startZ;
  const lengthSquared = deltaX * deltaX + deltaZ * deltaZ;
  const amount =
    lengthSquared < 0.000001
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((x - startX) * deltaX + (z - startZ) * deltaZ) /
              lengthSquared,
          ),
        );
  const closestX = startX + deltaX * amount;
  const closestZ = startZ + deltaZ * amount;
  const distanceX = x - closestX;
  const distanceZ = z - closestZ;
  const weights =
    edge === "ab"
      ? [1 - amount, amount, 0]
      : edge === "bc"
        ? [0, 1 - amount, amount]
        : [amount, 0, 1 - amount];
  return {
    x: closestX,
    z: closestZ,
    weightA: weights[0],
    weightB: weights[1],
    weightC: weights[2],
    distanceSquared: distanceX * distanceX + distanceZ * distanceZ,
  };
}
