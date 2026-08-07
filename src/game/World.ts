import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Scene } from "@babylonjs/core/scene";

export function createWorld(scene: Scene): void {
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

  const ground = MeshBuilder.CreateGround(
    "ground",
    { width: 1000, height: 1000 },
    scene,
  );
  const groundMaterial = new StandardMaterial("ground-material", scene);
  groundMaterial.diffuseColor = new Color3(0.32, 0.18, 0.08);
  groundMaterial.specularColor = Color3.Black();
  ground.material = groundMaterial;

  createDebugGrid(scene);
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
