import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import "@babylonjs/core/Rendering/outlineRenderer";

const HIT_FLASH_DURATION_SECONDS = 0.18;
const HIT_FLASH_ALPHA = 0.78;

export interface MeleeAttack {
  origin: Vector3;
  direction: Vector3;
  range: number;
  halfAngleCosine: number;
  damage: number;
}

/** Returns whether a spherical target overlaps a forward melee attack arc. */
export function isMeleeAttackHit(
  attack: Readonly<MeleeAttack>,
  targetPosition: Readonly<Vector3>,
  targetRadius: number,
): boolean {
  const offsetX = targetPosition.x - attack.origin.x;
  const offsetY = targetPosition.y - attack.origin.y;
  const offsetZ = targetPosition.z - attack.origin.z;
  const horizontalDistanceSquared = offsetX * offsetX + offsetZ * offsetZ;
  const distanceSquared =
    horizontalDistanceSquared + offsetY * offsetY;
  const maximumDistance = attack.range + targetRadius;

  if (distanceSquared > maximumDistance * maximumDistance) {
    return false;
  }
  if (horizontalDistanceSquared <= 0.0001) {
    return true;
  }

  const inverseHorizontalDistance =
    1 / Math.sqrt(horizontalDistanceSquared);
  const alignment =
    (offsetX * attack.direction.x + offsetZ * attack.direction.z) *
    inverseHorizontalDistance;
  return alignment >= attack.halfAngleCosine;
}

/** Briefly covers every visible mesh in red when its owner takes damage. */
export class HitFlash {
  private readonly meshes: readonly AbstractMesh[];
  private remainingSeconds = 0;

  constructor(meshes: readonly AbstractMesh[]) {
    this.meshes = meshes.filter(
      (mesh) => !mesh.isDisposed() && mesh.getTotalVertices() > 0,
    );

    for (const mesh of this.meshes) {
      mesh.overlayColor = Color3.Red();
      mesh.overlayAlpha = HIT_FLASH_ALPHA;
      mesh.renderOverlay = false;
    }
  }

  trigger(): void {
    this.remainingSeconds = HIT_FLASH_DURATION_SECONDS;
    this.setEnabled(true);
  }

  update(deltaSeconds: number): void {
    if (this.remainingSeconds <= 0) {
      return;
    }

    this.remainingSeconds = Math.max(
      0,
      this.remainingSeconds - deltaSeconds,
    );
    if (this.remainingSeconds === 0) {
      this.setEnabled(false);
    }
  }

  private setEnabled(enabled: boolean): void {
    for (const mesh of this.meshes) {
      if (!mesh.isDisposed()) {
        mesh.renderOverlay = enabled;
      }
    }
  }
}
