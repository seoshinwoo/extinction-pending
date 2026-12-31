import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import type { MapDefinition } from "./MapDefinition";

export async function createWorld(scene: Scene, map: MapDefinition) {
  const skyColor = new Color3(0.95, 0.78, 0.64);
  scene.clearColor = new Color4(skyColor.r, skyColor.g, skyColor.b, 1);
  scene.ambientColor = new Color3(0.15, 0.15, 0.17);
  scene.fogMode = Scene.FOGMODE_LINEAR;
  scene.fogStart = 170;
  scene.fogEnd = 4120;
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
  ambientLight.intensity = 0.86;
  ambientLight.diffuse = new Color3(0.77, 0.88, 1);
  ambientLight.groundColor = new Color3(0.52, 0.41, 0.45);

  const sunlight = new DirectionalLight(
    "sunlight",
    Vector3.FromArray(map.sunlightDirection ?? [0.57, -0.84, -0.44]).normalize(),
    scene,
  );
  sunlight.intensity = 0.85;
  sunlight.diffuse = new Color3(1, 0.82, 0.62);
  // Keep the shadow texels concentrated around the current encounter.
  sunlight.shadowFrustumSize = 1390;
  sunlight.shadowMinZ = 20;
  sunlight.shadowMaxZ = 3200;
  const lightOffset = sunlight.direction.scale(-1600);
  scene.onBeforeRenderObservable.add(() => {
    camera.getTarget().addToRef(lightOffset, sunlight.position);
  });

  const shadows = new ShadowGenerator(2048, sunlight);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = ShadowGenerator.QUALITY_HIGH;
  shadows.bias = 0.00022;
  shadows.normalBias = 0.42;
  shadows.setDarkness(0.12);

  const world = await map.create({ scene, camera, ambient: ambientLight, sunlight, shadows });
  return { ...world, camera, shadows };
}
