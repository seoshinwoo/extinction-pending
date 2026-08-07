import './style.css'
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Scene } from "@babylonjs/core/scene";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import "@babylonjs/loaders/glTF";

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error(`필수 HTML 요소를 찾을 수 없습니다: ${selector}`);
  }
  return element;
}

const canvas = requireElement<HTMLCanvasElement>("#game-canvas");

const engine = new Engine(canvas, true);
const scene = new Scene(engine);

// 배경색
scene.clearColor = new Color4(0.55, 0.75, 0.95, 1);

// 카메라 : 플레이어 주변을 마우스로 회전해서 볼 수 있는..
const camera = new ArcRotateCamera(
  "camera",
  -Math.PI / 2,
  Math.PI / 3,
  12,
  Vector3.Zero(),
  scene,
)

camera.attachControl(canvas, true);

// 빛
new HemisphericLight("light", new Vector3(0, 1, 0), scene);

// 흰색 바닥
const ground = MeshBuilder.CreateGround(
  "ground",
  {
    width: 16,
    height: 16,
  },
  scene,
);

const groundMaterial = new StandardMaterial("ground-material", scene);
groundMaterial.diffuseColor = Color3.White();
ground.material = groundMaterial;

// 플레이어 GLB 파일 불러오기
const result = await ImportMeshAsync(
  "/models/Trex_bighead.glb",
  scene
);

const player = result.meshes[0];
player.name = "player";
player.position = new Vector3(0, 0, 0);
player.rotation.y = Math.PI;

// 화면을 매 프레임 다시 그림
engine.runRenderLoop(() => {
  scene.render();
});

// 창 크기가 바뀌면 canvas 크기도 다시 맞춤
window.addEventListener("resize", () => {
  engine.resize();
});
