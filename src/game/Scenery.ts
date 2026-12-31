import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Facets } from "./SceneryModels";
import { smoothstep } from "./MapLayout";

export interface SceneryProp<Kind extends string> {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  height: number;
  depth: number;
}

// Reuse GPU buffers as the camera moves. Each model draws in a single call,
// including the coloured trunk, branches and leaves of all nearby trees.
export class Batch {
  private readonly mesh: Mesh;
  private data = new Float32Array(0);
  private count = 0;

  constructor(mesh: Mesh, material: StandardMaterial) {
    this.mesh = mesh;
    mesh.material = material;
    mesh.doNotSyncBoundingInfo = true;
    mesh.alwaysSelectAsActiveMesh = true;
    mesh.freezeWorldMatrix();
  }

  add(p: Omit<SceneryProp<string>, "kind">, scale: number): void {
    const offset = this.count * 16;
    if (offset === this.data.length) {
      const next = new Float32Array(Math.max(256, offset * 2));
      next.set(this.data);
      this.data = next;
      this.mesh.thinInstanceSetBuffer("matrix", this.data, 16, false);
    }
    const c = Math.cos(p.yaw) * scale;
    const s = Math.sin(p.yaw) * scale;
    this.data[offset] = c * p.width;
    this.data[offset + 2] = -s * p.width;
    this.data[offset + 5] = p.height * scale;
    this.data[offset + 8] = s * p.depth;
    this.data[offset + 10] = c * p.depth;
    this.data[offset + 12] = p.x;
    this.data[offset + 13] = p.y;
    this.data[offset + 14] = p.z;
    this.data[offset + 15] = 1;
    this.count++;
  }

  upload(): void {
    this.mesh.setEnabled(this.count > 0);
    this.mesh.thinInstanceCount = this.count;
    if (this.count > 0) this.mesh.thinInstanceBufferUpdated("matrix");
    this.count = 0;
  }
}

export function renderScatteredProps<Kind extends string>(
  scene: Scene,
  shadows: ShadowGenerator,
  props: SceneryProp<Kind>[],
  shapes: Record<Kind, { radius: number; height: number; collision: number }>,
  modelFor: (kind: Kind, distant?: boolean) => Facets,
  distantKind: Kind,
): void {
  const matte = new StandardMaterial(distantKind + "-matte", scene);
  matte.specularColor.setAll(0);
  const faded = new StandardMaterial(distantKind + "-cutaway-material", scene);
  faded.specularColor.setAll(0);
  faded.alpha = 0.15;
  const near = new Map<Kind, Batch>();
  const occluders = new Map<Kind, Batch>();
  for (const kind of Object.keys(shapes) as Kind[]) {
    const model = modelFor(kind);
    const mesh = model.mesh(kind, scene);
    near.set(kind, new Batch(mesh, matte));
    if (shapes[kind].collision) {
      shadows.addShadowCaster(mesh);
      occluders.set(kind, new Batch(model.mesh(kind + "-cutaway", scene), faded));
    }
  }
  const far = new Batch(modelFor(distantKind, true).mesh("distant-" + distantKind, scene), matte);
  const lastTarget = new Vector3(Infinity, 0, 0);
  const lastEye = new Vector3(Infinity, 0, 0);
  scene.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    if (!(camera instanceof ArcRotateCamera)) return;
    const target = camera.getTarget();
    const eye = camera.position;
    if (Vector3.DistanceSquared(lastTarget, target) < 4 && Vector3.DistanceSquared(lastEye, eye) < 4) return;
    lastTarget.copyFrom(target);
    lastEye.copyFrom(eye);
    const ray = eye.subtract(target);
    const lengthSquared = Math.max(0.01, ray.x ** 2 + ray.z ** 2);
    for (const p of props) {
      const dx = p.x - target.x;
      const dz = p.z - target.z;
      const distance = dx * dx + dz * dz;
      const shape = shapes[p.kind];
      if (!shape.collision) {
        if (distance < 680 ** 2) near.get(p.kind)!.add(p, 1 - smoothstep(430, 680, Math.sqrt(distance)));
        continue;
      }
      if (distance > 4200 ** 2) continue;
      if (distance > 1150 ** 2) {
        // Outside the shadow frustum, skip scenery behind the camera.
        if ((p.x - eye.x) * ray.x + (p.z - eye.z) * ray.z > 0) continue;
        if (p.kind === distantKind) far.add(p, 1);
        else if (distance < 2500 ** 2) near.get(p.kind)!.add(p, 1 - smoothstep(2000, 2500, Math.sqrt(distance)));
        continue;
      }
      // Fade only the props crossing the line of sight to the dinosaur.
      const t = Math.min(1, (dx * ray.x + dz * ray.z) / lengthSquared);
      const obstructs = t > 0 && target.y + t * ray.y < p.y + shape.height * p.height + 10 &&
        (dx - t * ray.x) ** 2 + (dz - t * ray.z) ** 2 < (shape.radius * p.width + 7) ** 2;
      (obstructs ? occluders : near).get(p.kind)!.add(p, 1);
    }
    for (const batch of near.values()) batch.upload();
    for (const batch of occluders.values()) batch.upload();
    far.upload();
  });
}
