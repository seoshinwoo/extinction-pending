import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import type { TerrainSurface } from "./Terrain";

const UFO_POSITION = { x: 6_933, z: 7_267 } as const;

/** Places the escape UFO at its fixed objective location. */
export async function createUfo(
  scene: Scene,
  terrain: TerrainSurface,
  shadows: ShadowGenerator,
): Promise<TransformNode> {
  const result = await ImportMeshAsync("/models/ufo.glb", scene);
  const ufo = new TransformNode("escape-ufo", scene);
  result.meshes[0].parent = ufo;

  ufo.position.set(UFO_POSITION.x, 0, UFO_POSITION.z);
  const initialBounds = ufo.getHierarchyBoundingVectors();
  ufo.position.y =
    terrain.getHeightAt(UFO_POSITION.x, UFO_POSITION.z) - initialBounds.min.y;

  for (const mesh of result.meshes) {
    shadows.addShadowCaster(mesh);
  }

  return ufo;
}
