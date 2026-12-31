import "@babylonjs/core/Bones/bone";
import "@babylonjs/core/Animations/animationGroup";
import "@babylonjs/loaders/glTF";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Engine } from "@babylonjs/core/Engines/engine";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { trexFiles, type Appearance } from "./game/Appearance";
import { PlayerHat } from "./game/PlayerHat";
import { trexSkinController } from "./skins/applyTrexSkin";
import { trexModel, type SkinCatalog } from "./skins/trex";

const initialAngle = 0.8;

// Keep one animated model for both menu screens. Only load the part that changed.
function trackSelection(load: (id: string) => Promise<unknown>) {
  let current: string | undefined = "";
  let pending: Promise<unknown> = Promise.resolve();
  return (id: string) => {
    if (current !== id) {
      current = id;
      const request = load(id).catch((error) => {
        if (pending === request) current = undefined;
        throw error;
      });
      pending = request;
    }
    return pending;
  };
}

export async function createDinoPreview(view: HTMLElement, catalog: SkinCatalog) {
  const canvas = view.querySelector("canvas")!;
  const engine = new Engine(canvas, true, { alpha: true });
  engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio, 2));
  const scene = new Scene(engine);
  // The preview handles dragging directly, including the cursor and focus.
  scene.detachControl();
  scene.clearColor = new Color4(0, 0, 0, 0);
  const camera = new ArcRotateCamera("preview", initialAngle, 1.4, 60, new Vector3(0, 11, 3.7), scene);
  camera.mode = ArcRotateCamera.ORTHOGRAPHIC_CAMERA;
  const sky = new HemisphericLight("sky", Vector3.Up(), scene);
  sky.groundColor = new Color3(0.38, 0.36, 0.41);
  sky.intensity = 0.96;
  const sun = new DirectionalLight("sun", new Vector3(-0.6, -0.85, -0.25), scene);
  sun.intensity = 1.58;
  const rim = new DirectionalLight("rim", new Vector3(0.55, -0.25, 0.65), scene);
  rim.diffuse = new Color3(1, 0.64, 0.33);
  rim.intensity = 2.05;

  const model = await ImportMeshAsync(import.meta.env.BASE_URL + trexModel, scene);
  const hat = new PlayerHat(model.skeletons[0], model.meshes[0]);
  const setHat = trackSelection((id) => hat.equip(id));
  const setSkin = trackSelection(trexSkinController(model.meshes, catalog, trexFiles.read));
  let animation = "";
  let hasHat = false;

  let drag: { pointerId: number; x: number; angle: number } | undefined;
  canvas.addEventListener("pointerdown", (event) => {
    if (animation !== "TRex_Idle" || drag || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, x: event.clientX, angle: camera.alpha };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (drag?.pointerId !== event.pointerId) return;
    const turns = (event.clientX - drag.x) / canvas.clientWidth;
    camera.alpha = drag.angle - turns * 2 * Math.PI;
  });
  const endDrag = (event: PointerEvent) => {
    if (drag?.pointerId === event.pointerId) drag = undefined;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("lostpointercapture", endDrag);

  const render = () => scene.render();
  function resize() {
    const { clientWidth: width, clientHeight: height } = view;
    if (!width || !height) {
      engine.stopRenderLoop(render);
      return;
    }
    // Center the orbit between the snout and tail. Leave room for the full
    // side profile and the tallest hat when viewed from behind.
    const frame = animation === "TRex_Idle"
      ? { width: 40, height: hasHat ? 40 : 28, y: hasHat ? 13 : 8, z: 1.5 }
      : { width: 33, height: hasHat ? 32 : 24, y: hasHat ? 13 : 9, z: 3.7 };
    const unit = Math.min(width / frame.width, height / frame.height);
    camera.target.y = frame.y;
    camera.target.z = frame.z;
    camera.orthoRight = width / (2 * unit);
    camera.orthoLeft = -camera.orthoRight;
    camera.orthoTop = height / (2 * unit);
    camera.orthoBottom = -camera.orthoTop;
    view.style.setProperty("--unit", unit + "px");
    view.style.setProperty("--ground", camera.target.y * unit + "px");
    engine.resize();
    engine.runRenderLoop(render);
  }
  new ResizeObserver(resize).observe(view);

  return async (appearance: Appearance, custom: boolean) => {
    const clip = custom ? "TRex_Idle" : "TRex_Walk";
    if (animation !== clip) {
      animation = clip;
      drag = undefined;
      camera.alpha = initialAngle;
      model.animationGroups.forEach((group) => group.stop(true));
      scene.getAnimationGroupByName(clip)!.start(true);
    }
    hasHat = !!appearance.hat;
    resize();
    await Promise.all([setSkin(appearance.skin), setHat(appearance.hat)]);
  };
}
