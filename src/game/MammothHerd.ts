import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import type { MeleeAttack } from "./Combat";
import { Mammoth } from "./Mammoth";
import type { MammothAllowedPosition } from "./Mammoth";
import type { Player } from "./Player";
import {
  PLAYER_START_POSITION,
  VOLCANO_POSITION,
} from "./Terrain";
import type { TerrainSurface } from "./Terrain";
import { MAMMOTH_SPAWN_POINTS } from "./MapLayout";

/** Owns all ten roaming actors created from one shared model load. */
export class MammothHerd {
  private readonly mammoths: readonly Mammoth[];

  private constructor(mammoths: readonly Mammoth[]) {
    this.mammoths = mammoths;
  }

  static async create(
    scene: Scene,
    terrain: TerrainSurface,
    shadows: ShadowGenerator,
    volcanoFootprintRadius: number,
  ): Promise<MammothHerd> {
    const asset = await LoadAssetContainerAsync(
      `${import.meta.env.BASE_URL}models/mammoth.glb`,
      scene,
    );
    const allowedPosition = createAllowedMammothRegion(
      terrain,
      volcanoFootprintRadius,
    );
    const mammoths = MAMMOTH_SPAWN_POINTS.map((spawn, index) => {
      if (!allowedPosition(spawn.x, spawn.z)) {
        throw new Error(
          "허용 구역 밖의 매머드 스폰 지점입니다: " + index,
        );
      }

      const position = new Vector3(
        spawn.x,
        terrain.getHeightAt(spawn.x, spawn.z),
        spawn.z,
      );
      const headingTowardVolcano = Math.atan2(
        VOLCANO_POSITION.x - spawn.x,
        VOLCANO_POSITION.z - spawn.z,
      );
      const headingVariation = ((index % 3) - 1) * 0.42;
      return Mammoth.create(
        asset,
        scene,
        terrain,
        shadows,
        position,
        headingTowardVolcano + headingVariation,
        index,
        allowedPosition,
        0x51f15e5d ^ Math.imul(index + 1, 0x9e3779b1),
      );
    });

    return new MammothHerd(mammoths);
  }

  update(deltaSeconds: number, player: Player): void {
    for (const mammoth of this.mammoths) {
      mammoth.update(deltaSeconds, player);
    }
  }

  receiveAttack(attack: Readonly<MeleeAttack>): boolean {
    for (const mammoth of this.mammoths) {
      if (mammoth.receiveAttack(attack)) {
        return true;
      }
    }
    return false;
  }
}

function createAllowedMammothRegion(
  terrain: TerrainSurface,
  volcanoFootprintRadius: number,
): MammothAllowedPosition {
  const approachX =
    VOLCANO_POSITION.x - PLAYER_START_POSITION.x;
  const approachZ =
    VOLCANO_POSITION.z - PLAYER_START_POSITION.z;
  const inverseApproachLength =
    1 / Math.hypot(approachX, approachZ);
  const normalizedApproachX = approachX * inverseApproachLength;
  const normalizedApproachZ = approachZ * inverseApproachLength;
  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  const volcanoClearance = volcanoFootprintRadius + 100;
  const volcanoClearanceSquared =
    volcanoClearance * volcanoClearance;

  return (x: number, z: number): boolean => {
    if (
      x < minX + 90 || x > maxX - 90 ||
      z < minZ + 90 || z > maxZ - 90
    ) {
      return false;
    }

    const fromVolcanoX = x - VOLCANO_POSITION.x;
    const fromVolcanoZ = z - VOLCANO_POSITION.z;
    if (
      fromVolcanoX * fromVolcanoX +
        fromVolcanoZ * fromVolcanoZ <
      volcanoClearanceSquared
    ) {
      return false;
    }

    // The UFO and alien are beyond the volcano along the player's route.
    // Keep that entire half-plane free as a dedicated boss arena.
    return (
      fromVolcanoX * normalizedApproachX +
        fromVolcanoZ * normalizedApproachZ <
      0
    );
  };
}
