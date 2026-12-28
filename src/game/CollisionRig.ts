import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { TerrainSurface } from "./Terrain";

export interface CollisionRigSegment {
  start: string;
  end?: string;
  radius: number;
  samples?: number;
}

interface ResolvedCollisionRigSegment {
  start: TransformNode;
  end?: TransformNode;
  radius: number;
  samples: number;
}

export interface CollisionRigSphere {
  center: Vector3;
  radius: number;
}

/**
 * A lightweight animated compound collider made from overlapping spheres.
 * The spheres follow named GLB nodes, so long bodies, limbs, tails, and trunks
 * retain their silhouette without evaluating a skinned triangle mesh on CPU.
 */
export class CollisionRig {
  private static readonly resolutionPasses = 2;
  private readonly segments: readonly ResolvedCollisionRigSegment[];
  private readonly spheres: CollisionRigSphere[];
  private readonly obstacleIds: number[] = [];
  private readonly obstacleIdSet = new Set<number>();
  private readonly temporaryFeetPosition = new Vector3();

  constructor(
    nodes: readonly TransformNode[],
    definitions: readonly CollisionRigSegment[],
  ) {
    const nodesByName = new Map<string, TransformNode>();
    for (const node of nodes) {
      if (!nodesByName.has(node.name)) {
        nodesByName.set(node.name, node);
      }
    }

    this.segments = definitions.map((definition) => {
      const start = nodesByName.get(definition.start);
      if (!start) {
        throw new Error(
          `충돌 리그 관절을 찾을 수 없습니다: ${definition.start}`,
        );
      }

      const end = definition.end
        ? nodesByName.get(definition.end)
        : undefined;
      if (definition.end && !end) {
        throw new Error(
          `충돌 리그 관절을 찾을 수 없습니다: ${definition.end}`,
        );
      }
      if (definition.radius <= 0) {
        throw new Error("충돌 리그 반지름은 0보다 커야 합니다.");
      }

      return {
        start,
        end,
        radius: definition.radius,
        samples: end
          ? Math.max(2, Math.floor(definition.samples ?? 2))
          : 1,
      };
    });

    this.spheres = this.segments.flatMap((segment) =>
      Array.from({ length: segment.samples }, () => ({
        center: new Vector3(),
        radius: segment.radius,
      })),
    );
  }

  /** Registers or updates the rig as a set of world collision obstacles. */
  syncObstacles(terrain: TerrainSurface): void {
    this.updateWorldSpheres();

    for (let index = 0; index < this.spheres.length; index += 1) {
      const sphere = this.spheres[index];
      const obstacle = {
        x: sphere.center.x,
        z: sphere.center.z,
        radius: sphere.radius,
        minY: sphere.center.y - sphere.radius,
        maxY: sphere.center.y + sphere.radius,
      };
      const obstacleId = this.obstacleIds[index];
      if (obstacleId === undefined) {
        const nextObstacleId = terrain.addCollisionObstacle(obstacle);
        this.obstacleIds.push(nextObstacleId);
        this.obstacleIdSet.add(nextObstacleId);
      } else {
        terrain.updateCollisionObstacle(obstacleId, obstacle);
      }
    }
  }

  /**
   * Resolves every animated sphere against the static/dynamic collision world,
   * applying each resulting horizontal correction to the actor root.
   */
  resolveRoot(root: TransformNode, terrain: TerrainSurface): void {
    this.updateWorldSpheres();

    for (let pass = 0; pass < CollisionRig.resolutionPasses; pass += 1) {
      for (const sphere of this.spheres) {
        this.temporaryFeetPosition.set(
          sphere.center.x,
          sphere.center.y - sphere.radius,
          sphere.center.z,
        );
        terrain.resolveCollisions(
          this.temporaryFeetPosition,
          sphere.radius,
          sphere.radius * 2,
          this.obstacleIdSet,
        );

        const correctionX =
          this.temporaryFeetPosition.x - sphere.center.x;
        const correctionZ =
          this.temporaryFeetPosition.z - sphere.center.z;
        if (
          Math.abs(correctionX) <= 0.000001 &&
          Math.abs(correctionZ) <= 0.000001
        ) {
          continue;
        }

        root.position.x += correctionX;
        root.position.z += correctionZ;
        for (const movingSphere of this.spheres) {
          movingSphere.center.x += correctionX;
          movingSphere.center.z += correctionZ;
        }
      }
    }

    root.computeWorldMatrix(true);
  }

  disposeObstacles(terrain: TerrainSurface): void {
    for (const obstacleId of this.obstacleIds) {
      terrain.removeCollisionObstacle(obstacleId);
    }
    this.obstacleIds.length = 0;
    this.obstacleIdSet.clear();
  }

  /** Returns the current animated body probes for non-blocking contact tests. */
  getWorldSpheres(): readonly CollisionRigSphere[] {
    this.updateWorldSpheres();
    return this.spheres;
  }

  private updateWorldSpheres(): void {
    let sphereIndex = 0;
    for (const segment of this.segments) {
      segment.start.computeWorldMatrix(true);
      const start = segment.start.getAbsolutePosition();
      if (segment.end) {
        segment.end.computeWorldMatrix(true);
        const end = segment.end.getAbsolutePosition();
        for (let sample = 0; sample < segment.samples; sample += 1) {
          Vector3.LerpToRef(
            start,
            end,
            sample / (segment.samples - 1),
            this.spheres[sphereIndex].center,
          );
          sphereIndex += 1;
        }
      } else {
        this.spheres[sphereIndex].center.copyFrom(start);
        sphereIndex += 1;
      }
    }
  }
}
