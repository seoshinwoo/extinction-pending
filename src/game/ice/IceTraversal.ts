import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { PlayerTraversal } from "../Player";
import type { TerrainSurface } from "../Terrain";
import { ICE_START } from "./IceLayout";

export class IceTraversal implements PlayerTraversal {
  readonly start = { ...ICE_START, yaw: ICE_START.yaw + 1.25 };
  private readonly terrain: TerrainSurface;
  private fallSpeed = 0;

  constructor(terrain: TerrainSurface) {
    this.terrain = terrain;
  }

  reset(): void {
    this.fallSpeed = 0;
  }

  move(position: Vector3, direction: Vector3, distance: number, dt: number): void {
    const { x, y, z } = position;
    const terrain = this.terrain;
    direction.scaleAndAddToRef(distance, position);
    terrain.constrainPosition(position);
    let ground = terrain.getHeightAt(position.x, position.z);

    // Project uphill input along a steep face instead of walking up the wall.
    if (ground - y > distance) {
      const dx = terrain.getHeightAt(position.x + 1, position.z) - terrain.getHeightAt(position.x - 1, position.z);
      const dz = terrain.getHeightAt(position.x, position.z + 1) - terrain.getHeightAt(position.x, position.z - 1);
      const along = (direction.z * dx - direction.x * dz) * distance / Math.max(0.001, dx * dx + dz * dz);
      position.set(x - dz * along, y, z + dx * along);
      terrain.constrainPosition(position);
      ground = terrain.getHeightAt(position.x, position.z);
      if (ground - y > distance) {
        position.set(x, y, z);
        ground = terrain.getHeightAt(x, z);
      }
    }

    if (this.fallSpeed === 0 && y - ground <= distance) {
      position.y = ground;
      return;
    }
    this.fallSpeed += 390 * dt;
    position.y = Math.max(ground, y - this.fallSpeed * dt);
    if (position.y === ground) this.fallSpeed = 0;
  }
}

// Pull the orbit in at a cliff, then lift it as needed. Restore the requested
// orbit after rendering so the camera can ease back out after a narrow pass.
export function followRidges(camera: ArcRotateCamera, terrain: TerrainSurface): void {
  camera.alpha = -Math.PI / 2 - ICE_START.yaw;
  camera.beta = 1.38;
  camera.radius = 198;
  camera.upperBetaLimit = 1.55;
  let requestedBeta = camera.beta;
  let requestedRadius = camera.radius;
  let clearRadius = camera.radius;
  camera.onAfterCheckInputsObservable.add(() => {
    requestedBeta = camera.beta;
    requestedRadius = camera.radius;
    clearRadius = Math.min(requestedRadius, clearRadius + 0.5 * camera.getEngine().getDeltaTime());
    const target = camera.targetHost?.getAbsolutePosition() ?? camera.getTarget();
    const dx = Math.cos(camera.alpha);
    const dz = Math.sin(camera.alpha);
    for (let d = 6; d <= clearRadius * Math.sin(camera.beta) + 6; d += 6) {
      const height = terrain.getHeightAt(target.x + d * dx, target.z + d * dz);
      const rise = height + 5 - target.y;
      if (rise <= 0 || rise < d / Math.tan(camera.beta)) continue;
      const limit = (d - 7) / Math.sin(camera.beta);
      if (limit >= 82) {
        clearRadius = Math.min(clearRadius, limit);
        break;
      }
      clearRadius = Math.min(clearRadius, 82);
      camera.beta = Math.min(camera.beta, Math.atan2(d, rise));
    }
    camera.radius = clearRadius;
    camera.targetScreenOffset.y = -camera.radius * 0.116;
  });
  camera.getScene().onAfterRenderObservable.add(() => {
    camera.beta = requestedBeta;
    camera.radius = requestedRadius;
  });
}
