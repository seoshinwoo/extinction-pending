import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Scene } from "@babylonjs/core/scene";

export function createWorld(scene: Scene): ShadowGenerator {
  scene.clearColor = new Color4(0.55, 0.75, 0.95, 1);

  const camera = new ArcRotateCamera(
    "camera",
    -Math.PI / 2,
    Math.PI / 5,
    300,
    new Vector3(0, 1.2, 0),
    scene,
  );
  camera.attachControl(scene.getEngine().getRenderingCanvas(), true);

  const sunlight = new DirectionalLight(
    "sunlight",
    new Vector3(-0.4, -1, -0.3),
    scene,
  );
  sunlight.intensity = 1.2;
  sunlight.position = new Vector3(50, 120, 40);
  sunlight.setDirectionToTarget(Vector3.Zero());
  sunlight.autoCalcShadowZBounds = true;

  const shadows = new ShadowGenerator(2048, sunlight);
  shadows.usePercentageCloserFiltering = true;
  shadows.filteringQuality = ShadowGenerator.QUALITY_HIGH;
  shadows.bias = 0.0005;

  const ground = MeshBuilder.CreateGround(
    "ground",
    { width: 1000, height: 1000 },
    scene,
  );
  const groundMaterial = new StandardMaterial("ground-material", scene);
  groundMaterial.diffuseColor = new Color3(0.42, 0.46, 0.18);
  groundMaterial.specularColor = Color3.Black();
  ground.material = groundMaterial;
  ground.receiveShadows = true;

  createDebugGrid(scene);
  return shadows;
}

function createDebugGrid(scene: Scene): void {
  const halfSize = 500;
  const cellSize = 25;
  const lineHeight = 0.02;
  const lines: Vector3[][] = [];

  for (let position = -halfSize; position <= halfSize; position += cellSize) {
    lines.push([
      new Vector3(position, lineHeight, -halfSize),
      new Vector3(position, lineHeight, halfSize),
    ]);
    lines.push([
      new Vector3(-halfSize, lineHeight, position),
      new Vector3(halfSize, lineHeight, position),
    ]);
  }

  const grid = MeshBuilder.CreateLineSystem("debug-grid", { lines }, scene);
  grid.color = new Color3(0.75, 0.48, 0.2);
}
