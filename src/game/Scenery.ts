import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { Scene } from "@babylonjs/core/scene";
import { sceneryModel, species } from "./SceneryModels";
import type { Facets, Species } from "./SceneryModels";
import {
  PLAYER_START_POSITION,
  ashCover,
  createRandom,
  smoothstep,
  trailDistance,
} from "./MapLayout";
import type { TerrainSurface } from "./Terrain";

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

type Prop = SceneryProp<Species>;

const CELL = 360;
const FAR = 4300;
const DISTANT_TREES = new Set<Species>(["acacia", "gold", "pine", "cycad"]);
const LOW = new Set<Species>(["fern", "berry", "bush", "grass", "flowers", "gravel"]);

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

  add(p: Omit<Prop, "kind">, scale: number): void {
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

function cellKey(i: number, j: number): number {
  return i * 100 + j;
}

export class Scenery {
  private readonly terrain: TerrainSurface;
  private readonly cells = new Map<number, Prop[]>();
  private readonly herbs = new Map<number, Prop[]>();

  constructor(terrain: TerrainSurface) {
    this.terrain = terrain;
  }

  place(
    kind: Species,
    x: number,
    z: number,
    yaw: number,
    width: number,
    height = width,
    depth = width,
    y = this.terrain.getHeightAt(x, z),
  ): void {
    const key = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key)!.push({ kind, x, y, z, yaw, width, height, depth });
  }

  // Small decorations are regenerated from cell coordinates when revisiting
  // a region. No map-wide grass buffer and no collision cost per blade.
  private groundCover(i: number, j: number): Prop[] {
    const key = cellKey(i, j);
    const cached = this.herbs.get(key);
    if (cached) return cached;
    const plants: Prop[] = [];
    const random = createRandom(key ^ 0x37a91);
    for (let patch = 0; patch < 113; patch++) {
      const px = (i + random()) * CELL;
      const pz = (j + random()) * CELL;
      const trail = trailDistance(px, pz);
      const ash = ashCover(px, pz);
      if (random() < ash * 0.91) continue;
      const gravel = trail < 22 + random() * 30 || ash > 0.7;
      if (gravel && random() < 0.8) continue;
      const flower = !gravel && random() < 0.14;
      const count = gravel ? 1 : 1 + Math.floor(random() * 3);
      for (let n = 0; n < count; n++) {
        const x = px + random() * 16 - 8;
        const z = pz + random() * 16 - 8;
        const size = 0.55 + random() * 0.72;
        if (gravel && Math.hypot(x - PLAYER_START_POSITION.x, z - PLAYER_START_POSITION.z) < 43)
          continue;
        plants.push({
          kind: gravel ? "gravel" : flower && n === 0 ? "flowers" : "grass",
          x,
          z,
          y: this.terrain.getHeightAt(x, z),
          yaw: random() * 6.28,
          width: size,
          height: size,
          depth: size,
        });
      }
    }
    this.herbs.set(key, plants);
    return plants;
  }

  render(scene: Scene, shadows?: ShadowGenerator): void {
    const material = new StandardMaterial("landscape-matte", scene);
    material.specularColor.setAll(0);
    const near = new Map<Species, Batch>();
    const far = new Map<Species, Batch>();
    for (const kind of species) {
      const mesh = sceneryModel(scene, kind);
      near.set(kind, new Batch(mesh, material));
      if (kind !== "grass" && kind !== "gravel" && kind !== "ridge") {
        shadows?.addShadowCaster(mesh);
      }
      if (DISTANT_TREES.has(kind)) {
        far.set(kind, new Batch(sceneryModel(scene, kind, true), material));
      }
    }

    const previousTarget = new Vector3(Infinity, 0, 0);
    scene.onBeforeRenderObservable.add(() => {
      const camera = scene.activeCamera;
      if (!(camera instanceof ArcRotateCamera)) return;
      const target = camera.getTarget();
      if (Vector3.DistanceSquared(previousTarget, target) < 16) return;
      previousTarget.copyFrom(target);

      const cx = Math.floor(target.x / CELL);
      const cz = Math.floor(target.z / CELL);
      const extent = Math.ceil(FAR / CELL);
      for (let i = cx - extent; i <= cx + extent; i++) {
        for (let j = cz - extent; j <= cz + extent; j++) {
          const key = cellKey(i, j);
          const cell = this.cells.get(key);
          const delta = Math.max(Math.abs(i - cx), Math.abs(j - cz));
          if (delta <= 3) {
            for (const p of this.groundCover(i, j)) {
              const d = Math.hypot(p.x - target.x, p.z - target.z);
              if (d < 660) near.get(p.kind)!.add(p, 1 - smoothstep(420, 660, d));
            }
          }
          if (!cell) continue;
          for (const p of cell) {
            const dx = p.x - target.x;
            const dz = p.z - target.z;
            const d2 = dx * dx + dz * dz;
            if (d2 > FAR * FAR) continue;
            if (LOW.has(p.kind)) {
              if (d2 < 1200 ** 2)
                near.get(p.kind)!.add(p, 1 - smoothstep(880, 1200, Math.sqrt(d2)));
              continue;
            }
            // Keep nearby props in the scene even when they occlude the player.
            const batch = d2 > 1300 ** 2 ? far.get(p.kind) : undefined;
            (batch ?? near.get(p.kind)!).add(p, 1);
          }
        }
      }
      for (const key of this.herbs.keys()) {
        const i = Math.round(key / 100);
        const j = key - i * 100;
        if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) > 3) this.herbs.delete(key);
      }
      for (const batch of near.values()) batch.upload();
      for (const batch of far.values()) batch.upload();
    });
  }
}
