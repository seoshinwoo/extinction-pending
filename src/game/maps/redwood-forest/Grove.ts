import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom, smoothstep } from "../../MapLayout";
import { Batch, type SceneryProp } from "../../Scenery";
import type { TerrainSurface } from "../../Terrain";
import { LOG } from "./FallenTree";
import { ELDER, START, trailDistance } from "./RedwoodLayout";
import { redwoodModel, rootsFor, rootSection } from "./RedwoodModels";
import { understoryModel, type UnderstoryKind } from "./Understory";

type Tree = Omit<SceneryProp<string>, "kind"> & { variant: number };
type Prop = SceneryProp<UnderstoryKind>;
const TAU = Math.PI * 2;
const roots = [0, 1, 2, 3].map(rootsFor);

function treeCollisions(tree: Tree, terrain: TerrainSurface): void {
  const { x, y, z, width, height, yaw } = tree;
  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  if (Math.max(minX - x, x - maxX, minZ - z, z - maxZ) > 200 * width + 32) return;
  terrain.addCollisionObstacle({
    x, z, radius: 72 * width, minY: y - 95 * height, maxY: y + 1200 * height,
  });
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const root of roots[tree.variant]) {
    // The same curved profile drives the mesh and the tapered chain of colliders.
    for (let t = 0.06; t < 0.95; t += 0.18) {
      const section = rootSection(root, t);
      const u = x + width * (c * section.x + s * section.z);
      const v = z + width * (c * section.z - s * section.x);
      const top = y + height * section.height;
      if (top < terrain.getHeightAt(u, v) + 2) continue;
      terrain.addCollisionObstacle({
        x: u, z: v, radius: width * section.width * 0.9, minY: y - height * 86, maxY: top,
      });
    }
  }
}

function plantRedwoods(terrain: TerrainSurface): Tree[] {
  const trees: Tree[] = [];
  const random = createRandom(73121);
  function plant(x: number, z: number, width: number, height: number, variant: number, yaw: number) {
    const tree = { x, y: terrain.getHeightAt(x, z), z, width, height, depth: width, variant, yaw };
    trees.push(tree);
    treeCollisions(tree, terrain);
  }
  // Two trunks frame the first view. Keep the gap open all the way to the elder.
  plant(ELDER.x, ELDER.z, 2.35, 1.85, 3, 0);
  plant(2035, 1150, 1.35, 1.3, 1, 1.7);
  plant(2460, 1255, 1.28, 1.22, 0, 0.8);
  plant(1890, 1850, 0.91, 1.12, 2, 1.5);
  plant(1550, 2090, 1.25, 1.3, 1, 0.4);
  plant(1580, 1475, 0.97, 1, 0, 2.3);
  plant(2700, 2210, 1, 1.24, 1, 1.5);
  plant(3000, 1370, 0.72, 0.86, 2, 1.1);
  plant(3070, 1930, 0.82, 0.96, 0, 2.1);
  plant(3450, 1580, 0.9, 1.1, 1, 2.3);

  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  const spacing = 340;
  const landmarks = trees.slice();
  for (let i = minX - 2140; i < maxX + 2140; i += spacing) {
    for (let j = minZ - 2140; j < maxZ + 2140; j += spacing) {
      const x = i + random() * 200, z = j + random() * 200;
      const size = 0.42 + random() ** 1.5 * 0.8;
      const clearance = 175 * size;
      if (x > 1580 && x < 3530 && z > 930 && z < 2070) continue;
      if (Math.hypot(x - ELDER.x, z - ELDER.z) < clearance + 420 ||
          trailDistance(x, z) < clearance + 60 ||
          landmarks.some(p => Math.hypot(p.x - x, p.z - z) < clearance + 136 * p.width)) continue;
      const y = terrain.getHeightAt(x, z);
      if (Math.abs(terrain.getHeightAt(x + 80, z) - y) > 31 ||
          Math.abs(terrain.getHeightAt(x, z + 80) - y) > 31) continue;
      plant(x, z, size, size * 0.62 + 0.37 + random() * 0.3, Math.floor(random() * 3), random() * TAU);
    }
  }
  return trees;
}

function plantUnderstory(terrain: TerrainSurface, trees: Tree[]): Prop[] {
  const props: Prop[] = [];
  const random = createRandom(12347);
  function place(kind: UnderstoryKind, x: number, z: number, size: number): void {
    const y = terrain.getHeightAt(x, z);
    const prop = { kind, x, y, z, width: size, depth: size, height: size, yaw: random() * TAU };
    if (kind === "twigs") {
      // Lay long sticks along a contour so their ends stay on the ground.
      const dx = terrain.getHeightAt(x + 5, z) - terrain.getHeightAt(x - 5, z);
      const dz = terrain.getHeightAt(x, z + 5) - terrain.getHeightAt(x, z - 5);
      if (Math.hypot(dx, dz) > 1.8) return;
      if (Math.hypot(dx, dz) > 0.6) prop.yaw = Math.atan2(dx, dz);
    } else if (kind !== "fern") {
      const radius = { stone: 13, fir: 2.8, stump: 19 }[kind] * size;
      const height = { stone: 12, fir: 112, stump: 34 }[kind] * size;
      terrain.addCollisionObstacle({ x, z, radius, minY: y - size * 20, maxY: y + height });
    }
    props.push(prop);
  }

  for (const tree of trees) {
    const count = tree.variant === 3 ? 20 : 3;
    for (let i = 0; i < count; i++) {
      const a = random() * TAU;
      const r = (93 + 118 * random()) * tree.width;
      const x = tree.x + r * Math.cos(a), z = tree.z + r * Math.sin(a);
      if (Math.abs(z - LOG.z) < 94 && x > LOG.start - 100 && x < LOG.end + 155) continue;
      if (trailDistance(x, z) < 64 || Math.hypot(x - START.x, z - START.z) < 175) continue;
      const scale = 0.56 + random() * 0.95;
      const roll = random();
      const kind = roll < 0.3 ? "fir" : roll < 0.38 ? "stump" : "stone";
      place(kind, x, z, scale);
      for (let k = 0; k < 3; k++) {
        const angle = a + k * 1.25;
        place("fern", x + 19 * Math.cos(angle), z + 19 * Math.sin(angle), 0.65 + random() * 0.76);
      }
    }
  }

  const entrance: [UnderstoryKind, number, number, number][] = [
    ["stone", -105, -31, 1.46], ["fern", -86, -19, 1.4], ["fern", -111, 4, 1.69],
    ["stone", -143, 39, 1.28], ["fern", -130, 56, 1.25], ["fern", -52, -55, 0.76],
    ["stone", 99, 11, 1.52], ["stone", 138, -2, 1.33], ["fern", 79, 5, 1.22],
    ["fern", 103, -14, 1.67], ["fern", 125, 13, 1.05], ["fern", 82, 51, 0.86],
    ["twigs", -48, 7, 0.9], ["twigs", 31, -30, 1.1], ["twigs", 68, 27, 0.7],
    ["fir", 128, 205, 0.82], ["fir", 163, 238, 1.1], ["fir", -207, 299, 0.72],
    ["fir", 267, 356, 1.42], ["stump", 171, 118, 0.97],
  ];
  for (const [kind, x, z, size] of entrance) place(kind, START.x + x, START.z + z, size);
  // Fern banks follow the edges of the root path and the lip of the lookout.
  for (const [x, z, size] of [
    [2188, 1166, 1.26], [2333, 1237, 1.12], [2150, 1440, 1.41],
    [2192, 1910, 1.62], [2131, 1980, 1.34], [2004, 1945, 1.16],
    [2012, 2116, 1.35], [1918, 2160, 1.51], [1833, 2314, 1.21],
    [2945, 1558, 1.63], [2990, 1736, 1.37], [3098, 1575, 1.12],
  ]) {
    place("stone", x, z, size);
    place("fern", x - 9, z + 15, size);
    place("fern", x + 12, z - 16, size * 1.13);
    place("fern", x + 24, z + 4, size * 0.62);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 17; i++) {
      const x = 2510 + i * 22 + random() * 25;
      const z = LOG.z + side * (108 + random() * 175);
      const size = random();
      if (size < 0.2) place("fir", x, z, 0.84 + size * 3);
      else place("stone", x, z, 1.25 + size ** 2 * 3.2);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 27; i++) {
      const x = ELDER.x + side * (101 + random() * 72);
      const z = LOG.z - 266 + random() * 486;
      if (trailDistance(x, z) < 48 || (side < 0 && z > 1790)) continue;
      place("stone", x, z, 0.75 + random() ** 1.6 * 1.72);
      if (i % 2 === 0) place("fern", x - side * 18, z - 8, 0.96 + random() * 0.7);
    }
  }
  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  for (let i = minX; i < maxX; i += 115) {
    for (let j = minZ; j < maxZ; j += 115) {
      place("twigs", i + random() * 115, j + random() * 115, 0.57 + random() * 0.62);
    }
  }
  return props;
}

export function createGrove({ scene, camera, shadows }: MapContext, terrain: TerrainSurface) {
  const trees = plantRedwoods(terrain);
  const props = plantUnderstory(terrain, trees);
  const wood = new StandardMaterial("redwood-bark", scene);
  wood.specularColor.setAll(0.01);
  const cutaway = wood.clone("redwood-cutaway");
  const plane = new Plane(0, 0, 1, 0);
  cutaway.clipPlane = plane;
  const batches: Batch[] = [];
  function batch(name: string, model: ReturnType<typeof redwoodModel>, material: StandardMaterial, cast: boolean) {
    const mesh = model.mesh(name, scene);
    if (cast) shadows.addShadowCaster(mesh);
    const group = new Batch(mesh, material);
    batches.push(group);
    return group;
  }
  const stands = roots.map((_, variant) => {
    const tree = redwoodModel(variant, false);
    return {
      near: batch("sequoia-" + variant, tree, wood, true),
      cut: batch("sequoia-cut-" + variant, tree, cutaway, true),
      far: batch("sequoia-far-" + variant, redwoodModel(variant, true), wood, false),
    };
  });
  const small = new Map<UnderstoryKind, Batch>();
  for (const kind of ["stone", "fern", "fir", "twigs", "stump"] as const) {
    small.set(kind, batch("redwood-" + kind, understoryModel(kind), wood, kind !== "twigs"));
  }

  const lastTarget = new Vector3(Infinity, 0, 0);
  const lastEye = lastTarget.clone();
  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget(), eye = camera.position;
    if (Vector3.DistanceSquared(target, lastTarget) < 1 && Vector3.DistanceSquared(eye, lastEye) < 1) return;
    lastTarget.copyFrom(target);
    lastEye.copyFrom(eye);
    const ray = eye.subtract(target);
    ray.normalizeToRef(plane.normal);
    plane.d = -Vector3.Dot(plane.normal, target) - 18;
    const length2 = Math.max(1, ray.x ** 2 + ray.z ** 2);
    for (const tree of trees) {
      const dx = tree.x - target.x, dz = tree.z - target.z;
      const d2 = dx ** 2 + dz ** 2;
      if (d2 > (scene.fogEnd + 950) ** 2) continue;
      const stand = stands[tree.variant];
      if (d2 > 1250 ** 2) {
        if ((tree.x - eye.x) * ray.x + (tree.z - eye.z) * ray.z < 0) stand.far.add(tree, 1);
        continue;
      }
      const t = Math.min(1, (dx * ray.x + dz * ray.z) / length2);
      const h = (target.y + t * ray.y - tree.y) / tree.height;
      const radius = (h < 52 ? 133 : 72) * tree.width;
      const occludes = t > 0 && (dx - t * ray.x) ** 2 + (dz - t * ray.z) ** 2 < radius ** 2;
      (occludes ? stand.cut : stand.near).add(tree, 1);
    }
    for (const prop of props) {
      const d2 = (prop.x - target.x) ** 2 + (prop.z - target.z) ** 2;
      const limit = prop.kind === "fir" ? 1620 : prop.kind === "twigs" ? 450 : 800;
      if (d2 > limit ** 2) continue;
      if (prop.kind === "fir" || prop.kind === "stump") {
        const dx = prop.x - target.x, dz = prop.z - target.z;
        const t = Math.min(1, (dx * ray.x + dz * ray.z) / length2);
        const tip = prop.y + (prop.kind === "fir" ? 122 : 38) * prop.height;
        if (t > 0 && target.y + t * ray.y < tip + 6 &&
            (dx - t * ray.x) ** 2 + (dz - t * ray.z) ** 2 < (26 * prop.width + 6) ** 2) continue;
      }
      small.get(prop.kind)!.add(prop, 1 - smoothstep(limit * 0.74, limit, Math.sqrt(d2)));
    }
    for (const group of batches) group.upload();
  });
  return trees;
}
