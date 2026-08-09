import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { createAlien } from "./Alien";
import { Terrain } from "./Terrain";
import type { TerrainSurface } from "./Terrain";
import { createUfo } from "./Ufo";
import { VolcanoSystem } from "./VolcanoSystem";

export interface World {
  camera: ArcRotateCamera;
  shadows: ShadowGenerator;
  terrain: TerrainSurface;
  volcano: VolcanoSystem;
}

export async function createWorld(scene: Scene): Promise<World> {
  const skyColor = new Color3(0.55, 0.72, 0.78);
  scene.clearColor = new Color4(skyColor.r, skyColor.g, skyColor.b, 1);
  scene.ambientColor = new Color3(0.16, 0.18, 0.15);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00003;
  scene.fogColor = skyColor;

  const camera = new ArcRotateCamera(
    "camera",
    -3 * Math.PI / 4,
    Math.PI / 2.25,
    340,
    new Vector3(0, 1.2, 0),
    scene,
  );
  camera.minZ = 0.5;
  camera.maxZ = 45_000;
  camera.lowerRadiusLimit = 70;
  camera.upperRadiusLimit = 900;
  camera.attachControl(scene.getEngine().getRenderingCanvas(), true);

  const ambientLight = new HemisphericLight(
    "ambient-light",
    new Vector3(0.15, 1, 0.1),
    scene,
  );
  ambientLight.intensity = 0.6;
  ambientLight.diffuse = new Color3(0.78, 0.86, 0.78);
  ambientLight.groundColor = new Color3(0.22, 0.2, 0.17);

  const sunlight = new DirectionalLight(
    "sunlight",
    new Vector3(-0.4, -1, -0.3),
    scene,
  );
  sunlight.intensity = 1.05;
  sunlight.diffuse = new Color3(1, 0.89, 0.72);
  sunlight.position = new Vector3(50, 120, 40);
  sunlight.setDirectionToTarget(Vector3.Zero());
  sunlight.autoCalcShadowZBounds = true;

  const shadows = new ShadowGenerator(2048, sunlight);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = ShadowGenerator.QUALITY_HIGH;
  shadows.bias = 0.0005;

  const terrain = Terrain.create(scene);
  const volcano = await VolcanoSystem.create(scene, terrain);
  const ufo = await createUfo(scene, terrain, shadows);
  await createAlien(scene, terrain, shadows, ufo);
  return { camera, shadows, terrain, volcano };
}
