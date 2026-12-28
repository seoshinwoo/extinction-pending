import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export interface CollisionObstacle {
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  walkableTop?: boolean;
}

interface StoredObstacle extends CollisionObstacle {
  id: number;
  cellKeys: readonly string[];
}

interface StoredTriangle {
  id: number;
  a: Vector3;
  b: Vector3;
  c: Vector3;
  cellKeys: readonly string[];
}

interface StoredTriangleSurface {
  positionCount: number;
  triangleIds: readonly number[];
}

/** Lightweight broad-phase and sliding collision for thousands of static props. */
export class CollisionWorld {
  private static readonly cellSize = 96;
  private readonly cells = new Map<string, Set<number>>();
  private readonly triangleCells = new Map<string, Set<number>>();
  private readonly obstacles = new Map<number, StoredObstacle>();
  private readonly triangles = new Map<number, StoredTriangle>();
  private readonly triangleSurfaces = new Map<number, StoredTriangleSurface>();
  private nextId = 1;
  private nextTriangleId = 1;
  private nextTriangleSurfaceId = 1;

  add(obstacle: CollisionObstacle): number {
    const id = this.nextId;
    this.nextId += 1;
    const stored: StoredObstacle = {
      ...obstacle,
      id,
      cellKeys: this.getCoveredCellKeys(obstacle),
    };
    this.obstacles.set(id, stored);
    this.addToCells(stored);
    return id;
  }

  addTriangleSurface(positions: Float32Array): number {
    this.validateTrianglePositions(positions);

    const surfaceId = this.nextTriangleSurfaceId;
    this.nextTriangleSurfaceId += 1;
    const triangleIds: number[] = [];

    for (let offset = 0; offset < positions.length; offset += 9) {
      const id = this.nextTriangleId;
      this.nextTriangleId += 1;
      const triangle = this.createStoredTriangle(id, positions, offset);
      triangle.cellKeys = this.getTriangleCellKeys(triangle);
      this.triangles.set(id, triangle);
      this.addTriangleToCells(triangle);
      triangleIds.push(id);
    }

    this.triangleSurfaces.set(surfaceId, {
      positionCount: positions.length,
      triangleIds,
    });
    return surfaceId;
  }

  updateTriangleSurface(id: number, positions: Float32Array): void {
    this.validateTrianglePositions(positions);
    const surface = this.triangleSurfaces.get(id);
    if (!surface) {
      return;
    }
    if (positions.length !== surface.positionCount) {
      throw new Error(
        "충돌 표면을 갱신할 때는 기존과 같은 수의 삼각형이 필요합니다.",
      );
    }

    for (
      let triangleIndex = 0;
      triangleIndex < surface.triangleIds.length;
      triangleIndex += 1
    ) {
      const triangle = this.triangles.get(surface.triangleIds[triangleIndex]);
      if (!triangle) {
        continue;
      }

      const offset = triangleIndex * 9;
      triangle.a.set(
        positions[offset],
        positions[offset + 1],
        positions[offset + 2],
      );
      triangle.b.set(
        positions[offset + 3],
        positions[offset + 4],
        positions[offset + 5],
      );
      triangle.c.set(
        positions[offset + 6],
        positions[offset + 7],
        positions[offset + 8],
      );

      const nextCellKeys = this.getTriangleCellKeys(triangle);
      if (!haveSameCellKeys(triangle.cellKeys, nextCellKeys)) {
        this.removeTriangleFromCells(triangle);
        triangle.cellKeys = nextCellKeys;
        this.addTriangleToCells(triangle);
      }
    }
  }

  removeTriangleSurface(id: number): void {
    const surface = this.triangleSurfaces.get(id);
    if (!surface) {
      return;
    }

    for (const triangleId of surface.triangleIds) {
      const triangle = this.triangles.get(triangleId);
      if (!triangle) {
        continue;
      }
      this.removeTriangleFromCells(triangle);
      this.triangles.delete(triangleId);
    }
    this.triangleSurfaces.delete(id);
  }

  update(id: number, obstacle: CollisionObstacle): void {
    const previous = this.obstacles.get(id);
    if (!previous) {
      return;
    }

    this.removeFromCells(previous);
    const updated: StoredObstacle = {
      ...obstacle,
      id,
      cellKeys: this.getCoveredCellKeys(obstacle),
    };
    this.obstacles.set(id, updated);
    this.addToCells(updated);
  }

  remove(id: number): void {
    const obstacle = this.obstacles.get(id);
    if (!obstacle) {
      return;
    }

    this.removeFromCells(obstacle);
    this.obstacles.delete(id);
  }

  resolve(
    position: Vector3,
    playerRadius: number,
    playerHeight: number,
    ignoredObstacleIds?: ReadonlySet<number>,
  ): void {
    const nearbyIds = this.getNearbyObstacleIds(
      position.x,
      position.z,
      playerRadius,
    );
    const nearbyTriangleIds = this.getNearbyTriangleIds(
      position.x,
      position.z,
      playerRadius,
    );

    for (let iteration = 0; iteration < 4; iteration += 1) {
      let hadCollision = false;

      for (const id of nearbyIds) {
        if (ignoredObstacleIds?.has(id)) {
          continue;
        }
        const obstacle = this.obstacles.get(id);
        if (!obstacle) {
          continue;
        }

        const playerMinY = position.y + 0.35;
        const playerMaxY = position.y + playerHeight;
        if (playerMaxY <= obstacle.minY || playerMinY >= obstacle.maxY) {
          continue;
        }

        const deltaX = position.x - obstacle.x;
        const deltaZ = position.z - obstacle.z;
        const minimumDistance = playerRadius + obstacle.radius;
        const distanceSquared = deltaX * deltaX + deltaZ * deltaZ;
        if (distanceSquared >= minimumDistance * minimumDistance) {
          continue;
        }

        const distance = Math.sqrt(distanceSquared);
        const fallbackAngle = id * 2.399963229728653;
        const normalX =
          distance > 0.0001 ? deltaX / distance : Math.cos(fallbackAngle);
        const normalZ =
          distance > 0.0001 ? deltaZ / distance : Math.sin(fallbackAngle);
        const penetration = minimumDistance - distance + 0.025;
        position.x += normalX * penetration;
        position.z += normalZ * penetration;
        hadCollision = true;
      }

      for (const id of nearbyTriangleIds) {
        const triangle = this.triangles.get(id);
        if (
          triangle &&
          this.resolveTriangle(position, playerRadius, playerHeight, triangle)
        ) {
          hadCollision = true;
        }
      }

      if (!hadCollision) {
        break;
      }
    }
  }

  private getNearbyObstacleIds(x: number, z: number, radius: number): Set<number> {
    const result = new Set<number>();
    const minimumCellX = Math.floor((x - radius) / CollisionWorld.cellSize);
    const maximumCellX = Math.floor((x + radius) / CollisionWorld.cellSize);
    const minimumCellZ = Math.floor((z - radius) / CollisionWorld.cellSize);
    const maximumCellZ = Math.floor((z + radius) / CollisionWorld.cellSize);

    for (let cellZ = minimumCellZ; cellZ <= maximumCellZ; cellZ += 1) {
      for (let cellX = minimumCellX; cellX <= maximumCellX; cellX += 1) {
        const ids = this.cells.get(`${cellX}:${cellZ}`);
        ids?.forEach((id) => result.add(id));
      }
    }

    return result;
  }

  private getNearbyTriangleIds(
    x: number,
    z: number,
    radius: number,
  ): Set<number> {
    const result = new Set<number>();
    const minimumCellX = Math.floor((x - radius) / CollisionWorld.cellSize);
    const maximumCellX = Math.floor((x + radius) / CollisionWorld.cellSize);
    const minimumCellZ = Math.floor((z - radius) / CollisionWorld.cellSize);
    const maximumCellZ = Math.floor((z + radius) / CollisionWorld.cellSize);

    for (let cellZ = minimumCellZ; cellZ <= maximumCellZ; cellZ += 1) {
      for (let cellX = minimumCellX; cellX <= maximumCellX; cellX += 1) {
        const ids = this.triangleCells.get(`${cellX}:${cellZ}`);
        ids?.forEach((id) => result.add(id));
      }
    }

    return result;
  }

  private getCoveredCellKeys(obstacle: CollisionObstacle): string[] {
    const keys: string[] = [];
    const minimumCellX = Math.floor(
      (obstacle.x - obstacle.radius) / CollisionWorld.cellSize,
    );
    const maximumCellX = Math.floor(
      (obstacle.x + obstacle.radius) / CollisionWorld.cellSize,
    );
    const minimumCellZ = Math.floor(
      (obstacle.z - obstacle.radius) / CollisionWorld.cellSize,
    );
    const maximumCellZ = Math.floor(
      (obstacle.z + obstacle.radius) / CollisionWorld.cellSize,
    );

    for (let cellZ = minimumCellZ; cellZ <= maximumCellZ; cellZ += 1) {
      for (let cellX = minimumCellX; cellX <= maximumCellX; cellX += 1) {
        keys.push(`${cellX}:${cellZ}`);
      }
    }

    return keys;
  }

  private getTriangleCellKeys(triangle: StoredTriangle): string[] {
    const keys: string[] = [];
    const minimumCellX = Math.floor(
      Math.min(triangle.a.x, triangle.b.x, triangle.c.x) /
        CollisionWorld.cellSize,
    );
    const maximumCellX = Math.floor(
      Math.max(triangle.a.x, triangle.b.x, triangle.c.x) /
        CollisionWorld.cellSize,
    );
    const minimumCellZ = Math.floor(
      Math.min(triangle.a.z, triangle.b.z, triangle.c.z) /
        CollisionWorld.cellSize,
    );
    const maximumCellZ = Math.floor(
      Math.max(triangle.a.z, triangle.b.z, triangle.c.z) /
        CollisionWorld.cellSize,
    );

    for (let cellZ = minimumCellZ; cellZ <= maximumCellZ; cellZ += 1) {
      for (let cellX = minimumCellX; cellX <= maximumCellX; cellX += 1) {
        keys.push(`${cellX}:${cellZ}`);
      }
    }

    return keys;
  }

  private addToCells(obstacle: StoredObstacle): void {
    for (const key of obstacle.cellKeys) {
      let ids = this.cells.get(key);
      if (!ids) {
        ids = new Set<number>();
        this.cells.set(key, ids);
      }
      ids.add(obstacle.id);
    }
  }

  private removeFromCells(obstacle: StoredObstacle): void {
    for (const key of obstacle.cellKeys) {
      const ids = this.cells.get(key);
      ids?.delete(obstacle.id);
      if (ids?.size === 0) {
        this.cells.delete(key);
      }
    }
  }

  private addTriangleToCells(triangle: StoredTriangle): void {
    for (const key of triangle.cellKeys) {
      let ids = this.triangleCells.get(key);
      if (!ids) {
        ids = new Set<number>();
        this.triangleCells.set(key, ids);
      }
      ids.add(triangle.id);
    }
  }

  private removeTriangleFromCells(triangle: StoredTriangle): void {
    for (const key of triangle.cellKeys) {
      const ids = this.triangleCells.get(key);
      ids?.delete(triangle.id);
      if (ids?.size === 0) {
        this.triangleCells.delete(key);
      }
    }
  }

  private createStoredTriangle(
    id: number,
    positions: Float32Array,
    offset: number,
  ): StoredTriangle {
    return {
      id,
      a: new Vector3(
        positions[offset],
        positions[offset + 1],
        positions[offset + 2],
      ),
      b: new Vector3(
        positions[offset + 3],
        positions[offset + 4],
        positions[offset + 5],
      ),
      c: new Vector3(
        positions[offset + 6],
        positions[offset + 7],
        positions[offset + 8],
      ),
      cellKeys: [],
    };
  }

  private validateTrianglePositions(positions: Float32Array): void {
    if (positions.length % 9 !== 0) {
      throw new Error("충돌 표면의 위치 데이터는 삼각형 단위여야 합니다.");
    }
  }

  private resolveTriangle(
    position: Vector3,
    radius: number,
    height: number,
    triangle: StoredTriangle,
  ): boolean {
    const playerMinY = position.y + 0.35;
    const playerMaxY = position.y + height;
    const triangleMinY = Math.min(triangle.a.y, triangle.b.y, triangle.c.y);
    const triangleMaxY = Math.max(triangle.a.y, triangle.b.y, triangle.c.y);
    if (playerMaxY <= triangleMinY || playerMinY >= triangleMaxY) {
      return false;
    }

    let polygon = clipPolygonAtY(
      [triangle.a, triangle.b, triangle.c],
      playerMinY,
      true,
    );
    polygon = clipPolygonAtY(polygon, playerMaxY, false);
    if (polygon.length < 2) {
      return false;
    }

    const closest = closestPointOnPolygonXZ(position.x, position.z, polygon);
    const inside =
      polygon.length >= 3 &&
      pointInPolygonXZ(position.x, position.z, polygon);
    if (!inside && closest.distanceSquared >= radius * radius) {
      return false;
    }

    const distance = Math.sqrt(closest.distanceSquared);
    let directionX: number;
    let directionZ: number;
    let penetration: number;
    if (inside) {
      directionX = closest.x - position.x;
      directionZ = closest.z - position.z;
      penetration = radius + distance + 0.025;
    } else {
      directionX = position.x - closest.x;
      directionZ = position.z - closest.z;
      penetration = radius - distance + 0.025;
    }

    if (distance > 0.0001) {
      directionX /= distance;
      directionZ /= distance;
    } else {
      const centroidX =
        polygon.reduce((sum, vertex) => sum + vertex.x, 0) / polygon.length;
      const centroidZ =
        polygon.reduce((sum, vertex) => sum + vertex.z, 0) / polygon.length;
      directionX = closest.x - centroidX;
      directionZ = closest.z - centroidZ;
      const directionLength = Math.hypot(directionX, directionZ);
      if (directionLength <= 0.0001) {
        return false;
      }
      directionX /= directionLength;
      directionZ /= directionLength;
    }

    position.x += directionX * penetration;
    position.z += directionZ * penetration;
    return true;
  }
}

function clipPolygonAtY(
  polygon: readonly Vector3[],
  planeY: number,
  keepAbove: boolean,
): Vector3[] {
  const clipped: Vector3[] = [];
  if (polygon.length === 0) {
    return clipped;
  }

  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index];
    const next = polygon[(index + 1) % polygon.length];
    const currentInside = keepAbove ? current.y >= planeY : current.y <= planeY;
    const nextInside = keepAbove ? next.y >= planeY : next.y <= planeY;

    if (currentInside) {
      clipped.push(current);
    }
    if (currentInside !== nextInside) {
      const amount = (planeY - current.y) / (next.y - current.y);
      clipped.push(Vector3.Lerp(current, next, amount));
    }
  }

  return clipped;
}

function closestPointOnPolygonXZ(
  x: number,
  z: number,
  polygon: readonly Vector3[],
): { x: number; z: number; distanceSquared: number } {
  let closestX = polygon[0].x;
  let closestZ = polygon[0].z;
  let minimumDistanceSquared = Number.POSITIVE_INFINITY;

  for (let index = 0; index < polygon.length; index += 1) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    const edgeX = end.x - start.x;
    const edgeZ = end.z - start.z;
    const edgeLengthSquared = edgeX * edgeX + edgeZ * edgeZ;
    const amount =
      edgeLengthSquared > 0.000001
        ? Math.max(
            0,
            Math.min(
              1,
              ((x - start.x) * edgeX + (z - start.z) * edgeZ) /
                edgeLengthSquared,
            ),
          )
        : 0;
    const candidateX = start.x + edgeX * amount;
    const candidateZ = start.z + edgeZ * amount;
    const deltaX = x - candidateX;
    const deltaZ = z - candidateZ;
    const distanceSquared = deltaX * deltaX + deltaZ * deltaZ;
    if (distanceSquared < minimumDistanceSquared) {
      minimumDistanceSquared = distanceSquared;
      closestX = candidateX;
      closestZ = candidateZ;
    }
  }

  return { x: closestX, z: closestZ, distanceSquared: minimumDistanceSquared };
}

function pointInPolygonXZ(
  x: number,
  z: number,
  polygon: readonly Vector3[],
): boolean {
  let inside = false;
  for (
    let currentIndex = 0, previousIndex = polygon.length - 1;
    currentIndex < polygon.length;
    previousIndex = currentIndex, currentIndex += 1
  ) {
    const current = polygon[currentIndex];
    const previous = polygon[previousIndex];
    const crosses =
      current.z > z !== previous.z > z &&
      x <
        ((previous.x - current.x) * (z - current.z)) /
          (previous.z - current.z) +
          current.x;
    if (crosses) {
      inside = !inside;
    }
  }
  return inside;
}

function haveSameCellKeys(
  first: readonly string[],
  second: readonly string[],
): boolean {
  if (first.length !== second.length) {
    return false;
  }
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) {
      return false;
    }
  }
  return true;
}
