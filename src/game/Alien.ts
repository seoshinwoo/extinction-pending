import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { VOLCANO_POSITION } from "./Terrain";
import type { TerrainSurface } from "./Terrain";

const UFO_FRONT_MARGIN = 25;
const UNUSED_ASSET_MESHES = new Set(["Cube", "Icosphere"]);

/** Places an idle alien beneath the UFO, or in front when there is no clearance. */
export async function createAlien(
  scene: Scene,
  terrain: TerrainSurface,
  shadows: ShadowGenerator,
  ufo: TransformNode,
): Promise<TransformNode> {
  const result = await ImportMeshAsync("/models/alien.glb", scene);

  for (const mesh of result.meshes) {
    if (UNUSED_ASSET_MESHES.has(mesh.name)) {
      mesh.dispose(false, true);
    }
  }
  for (const light of result.lights) {
    light.dispose();
  }

  const alien = new TransformNode("ufo-alien", scene);
  const importedNodes = [...result.meshes, ...result.transformNodes];
  for (const node of importedNodes) {
    if (!node.isDisposed() && !node.parent) {
      node.parent = alien;
    }
  }

  const alienBounds = alien.getHierarchyBoundingVectors();
  const alienHeight = alienBounds.max.y - alienBounds.min.y;
  const alienRadius = Math.max(
    alienBounds.max.x - alienBounds.min.x,
    alienBounds.max.z - alienBounds.min.z,
  ) / 2;
  const ufoBounds = ufo.getHierarchyBoundingVectors();
  const ufoCenter = new Vector3(
    (ufoBounds.min.x + ufoBounds.max.x) / 2,
    (ufoBounds.min.y + ufoBounds.max.y) / 2,
    (ufoBounds.min.z + ufoBounds.max.z) / 2,
  );
  const groundBelowUfo = terrain.getHeightAt(ufoCenter.x, ufoCenter.z);
  const clearanceBelowUfo = ufoBounds.min.y - groundBelowUfo;

  let targetX = ufoCenter.x;
  let targetZ = ufoCenter.z;
  if (clearanceBelowUfo < alienHeight + 1) {
    const awayFromVolcano = new Vector3(
      ufoCenter.x - VOLCANO_POSITION.x,
      0,
      ufoCenter.z - VOLCANO_POSITION.z,
    ).normalize();
    const ufoRadius = Math.max(
      ufoBounds.max.x - ufoBounds.min.x,
      ufoBounds.max.z - ufoBounds.min.z,
    ) / 2;
    const frontDistance = ufoRadius + alienRadius + UFO_FRONT_MARGIN;
    targetX += awayFromVolcano.x * frontDistance;
    targetZ += awayFromVolcano.z * frontDistance;
  }

  alien.position.set(
    targetX,
    terrain.getHeightAt(targetX, targetZ) - alienBounds.min.y,
    targetZ,
  );
  alien.rotation.y = Math.atan2(
    VOLCANO_POSITION.x - targetX,
    VOLCANO_POSITION.z - targetZ,
  );

  for (const mesh of result.meshes) {
    if (!mesh.isDisposed() && mesh.getTotalVertices() > 0) {
      shadows.addShadowCaster(mesh);
    }
  }

  const idle = result.animationGroups.find(
    (animation) => animation.name === "Alien_Idle",
  );
  if (!idle) {
    throw new Error("외계인 대기 애니메이션을 찾을 수 없습니다: Alien_Idle");
  }
  idle.start(true, 1);

  return alien;
}
