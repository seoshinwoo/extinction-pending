import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom, fractalNoise, smoothstep } from "../MapLayout";
import { Batch } from "../Scenery";
import { Facets } from "../SceneryModels";
import type { TerrainSurface } from "../Terrain";
import { ICE_START, isClearZone } from "./IceLayout";

type Point = [number, number, number];
const TAU = Math.PI * 2;

function fir(model: Facets, distant: boolean): void {
  model.loft(distant ? 4 : 7, [[-6, 5, 5], [32, 3, 3]], 0x644539);
  const sides = distant ? 5 : 12;
  for (const [base, radius, green, snow] of [
    [16, 25, 0x124542, 0xadd4e5],
    [32, 21, 0x155352, 0xc2e3ee],
    [48, 16, 0x1a6361, 0xd5edf4],
    [64, 11, 0x287777, 0xe9f8fb],
  ]) {
    const peak: Point = [1, base + 31, -1];
    const bottom: Point = [0, base + 2, 0];
    const branch: Point[] = [];
    const cap: Point[] = [];
    for (let i = 0; i < sides; i++) {
      const angle = i * TAU / sides + base;
      const tip = !distant && i % 2 === 0;
      const r = radius * (tip || distant ? 1 : 0.73);
      const x = r * Math.cos(angle);
      const z = r * Math.sin(angle);
      branch.push([x, base - (tip ? 4 : 0), z]);
      cap.push([x * 0.9, base + (tip ? 2 : 7), z * 0.9]);
    }
    for (let i = 0; i < sides; i++) {
      const next = (i + 1) % sides;
      if (!distant) model.triangle(bottom, branch[next], branch[i], green, 0.76);
      model.triangle(branch[i], branch[next], cap[i], green);
      model.triangle(cap[i], branch[next], cap[next], green);
      model.triangle(cap[i], cap[next], peak, snow);
    }
  }
}

function shards(model: Facets): void {
  // Lean the outer prisms away from the central spire, with slanted cut faces.
  for (const [x, z, leanX, leanZ, height, radius] of [
    [0, 0, -5, 4, 54, 10],
    [8, -4, 14, -6, 32, 7],
    [-9, -6, -8, -6, 21, 6],
    [3, 10, 4, 7, 16, 5],
  ]) {
    const base: Point[] = [];
    const rim: Point[] = [];
    const peak: Point = [x + leanX + 2, height, z + leanZ];
    for (let i = 0; i < 5; i++) {
      const angle = i * TAU / 5 + x;
      const u = Math.cos(angle) * radius;
      const v = Math.sin(angle) * radius;
      base.push([x + u, -10, z + v]);
      rim.push([x + leanX + u * 0.79, height * 0.78 + v * 0.62, z + leanZ + v * 0.79]);
    }
    for (let i = 0; i < 5; i++) {
      const next = (i + 1) % 5;
      model.triangle(base[i], base[next], rim[i], 0x289acc);
      model.triangle(rim[i], base[next], rim[next], i % 2 ? 0x56dbef : 0x4dbbe0);
      model.triangle(rim[i], rim[next], peak, 0xaff9ff);
    }
  }
}

const shapes = {
  fir: { radius: 25, collision: 4.6, height: 95 },
  slate: { radius: 22, collision: 18, height: 25 },
  shards: { radius: 20, collision: 14, height: 54 },
  grass: { radius: 5, collision: 0, height: 7 },
  pebbles: { radius: 7, collision: 0, height: 3 },
};
type Kind = keyof typeof shapes;

function modelFor(kind: Kind, distant = false): Facets {
  const model = new Facets();
  switch (kind) {
    case "fir":
      fir(model, distant);
      break;
    case "shards":
      shards(model);
      break;
    case "slate":
      model.loft(8, [[-14, 20, 17], [3, 22, 19], [18, 18, 15, -2], [21, 11, 10]], 0x475570, 0.35);
      model.loft(8, [[13, 18, 15, -2], [18, 20, 17, -2], [24, 11, 9, -3]], 0xe2f6ff, 0.28);
      break;
    case "grass":
      for (let i = 0; i < 7; i++) {
        const x = Math.cos(i * 2.4);
        const z = Math.sin(i * 2.4);
        const a: Point = [x - z, -1, z + x];
        const b: Point = [x + z, -1, z - x];
        const tip: Point = [x * 4 + 2, 3 + (i % 3) * 2, z * 4];
        const color = i % 2 ? 0xd69a48 : 0xffce79;
        model.triangle(a, b, tip, color);
        model.triangle(b, a, tip, color);
      }
      break;
    case "pebbles":
      model.loft(5, [[-2, 4, 3], [2, 3, 2], [3, 1, 1]], 0xb4d6e7);
      model.loft(5, [[-2, 2, 2, 5, 3], [1, 1, 1, 5, 3]], 0x718ba1);
      break;
  }
  return model;
}

interface Prop {
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  height: number;
  depth: number;
}

function plant(terrain: TerrainSurface): Prop[] {
  const random = createRandom(0x501ace);
  const props: Prop[] = [];
  function place(kind: Kind, x: number, z: number, size: number): void {
    const y = terrain.getHeightAt(x, z);
    const shape = shapes[kind];
    const r = shape.radius * size;
    if (y < -70) return;
    for (const offset of [-r, r]) {
      if (
        Math.abs(terrain.getHeightAt(x + offset, z) - y) > r * 0.46 ||
        Math.abs(terrain.getHeightAt(x, z + offset) - y) > r * 0.46
      ) return;
    }
    const height = size * (0.81 + random() * 0.39);
    props.push({ kind, x, y, z, width: size, depth: size, height, yaw: random() * TAU });
    if (shape.collision) {
      terrain.addCollisionObstacle({
        x, z, radius: shape.collision * size, minY: y - 4, maxY: y + shape.height * height,
      });
    }
  }

  // Frame the glacier pass, leaving the left-hand igloo visible at spawn.
  const entrance: [Kind, number, number, number][] = [
    ["fir", -51, -103, 1.16], ["fir", 12, -132, 0.81], ["slate", -41, -74, 0.69],
    ["shards", -54, 89, 0.91], ["slate", -85, 65, 0.65], ["fir", 8, 142, 1.29],
    ["fir", 103, 130, 0.84], ["fir", 154, 164, 1.26], ["slate", 131, 98, 0.78],
    ["shards", 99, -213, 0.92], ["fir", 250, 247, 1.38], ["fir", 284, 182, 0.93],
    ["grass", -46, 59, 1.34], ["grass", -43, 53, 0.89], ["pebbles", -29, -42, 1.1],
    ["grass", -20, -57, 1.09], ["pebbles", 11, 48, 1.2], ["pebbles", 97, 72, 1.5],
  ];
  const c = Math.cos(ICE_START.yaw);
  const s = Math.sin(ICE_START.yaw);
  for (const [kind, ahead, right, size] of entrance) {
    place(kind, ICE_START.x + s * ahead + c * right, ICE_START.z + c * ahead - s * right, size);
  }

  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  const spacing = 70;
  for (let i = minX; i < maxX - spacing; i += spacing) {
    for (let j = minZ; j < maxZ - spacing; j += spacing) {
      const x = i + (0.25 + random() * 0.5) * spacing;
      const z = j + (0.25 + random() * 0.5) * spacing;
      if (isClearZone(x, z) || Math.hypot(x - ICE_START.x, z - ICE_START.z) < 360) continue;
      const forest = smoothstep(0.4, 0.68, fractalNoise(x / 710 + 2, z / 710, 3));
      if (random() < 0.1 + forest * 0.67) {
        const rocky = fractalNoise(x / 320, z / 320 - 4, 2);
        const kind = random() < forest * 0.9 ? "fir" : rocky > 0.59 ? "shards" : "slate";
        place(kind, x, z, 0.59 + random() ** 1.5 * 0.99);
      }
      if (random() < 0.46) {
        const kind = random() < forest * 0.6 + 0.21 ? "grass" : "pebbles";
        for (let n = 0; n < 3; n++) {
          const px = x + 14 + random() * 21;
          const pz = z + random() * 24 - 12;
          if (!isClearZone(px, pz)) place(kind, px, pz, 0.6 + random() * 0.96);
        }
      }
    }
  }
  return props;
}

export function createPolarScenery(scene: Scene, terrain: TerrainSurface, shadows: ShadowGenerator): void {
  const props = plant(terrain);
  const matte = new StandardMaterial("polar-matte", scene);
  matte.specularColor.setAll(0);
  const faded = new StandardMaterial("polar-cutaway", scene);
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
  const far = new Batch(modelFor("fir", true).mesh("distant-fir", scene), matte);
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
        if (p.kind === "fir") far.add(p, 1);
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
