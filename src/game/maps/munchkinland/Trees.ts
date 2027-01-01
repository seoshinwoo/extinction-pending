import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { Batch } from "../../Scenery";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { TREES, TREE_RADIUS } from "./Layout";

type Point = [number, number, number];
const TAU = Math.PI * 2;
const TRUNK = 22;
const CANOPY = 137;
// Deep underside, midtones, two tones of new flowers and hanging blossom tips.
const PALETTES = [
  [0x8e2864, 0xd33278, 0xfa545d, 0xff9261, 0xffc76e, 0xffef8c],
  [0x4f3097, 0x7547c4, 0xb455df, 0xff83d4, 0xffb1cd, 0x70ffff],
  [0xae3a49, 0xec5932, 0xfc8a1e, 0xffbf34, 0xffdf76, 0xff87ad],
];

function round(angle: number, radius: number, y: number): Point {
  return [radius * Math.cos(angle), y, radius * Math.sin(angle)];
}

// Sweep rings perpendicular to each joint so the outer, near-horizontal
// sections of a branch are as substantial as the upright sections.
function limb(m: Facets, path: Point[], radii: number[], sides: number): void {
  let lower: Point[] = [];
  const points = path.map(([x, y, z]) => new Vector3(x, y, z));
  for (let i = 0; i < points.length; i++) {
    const dir = points[Math.min(i + 1, points.length - 1)].subtract(points[Math.max(0, i - 1)]).normalize();
    const axis = Vector3.Cross(dir, Vector3.Right()).normalize();
    const tangent = Vector3.Cross(axis, dir);
    const upper: Point[] = [];
    for (let j = 0; j < sides; j++) {
      const a = (j * TAU) / sides;
      const r = radii[i] * (1 + 0.09 * Math.sin(3 * a));
      const p = points[i].add(axis.scale(r * Math.cos(a))).add(tangent.scale(r * Math.sin(a)));
      upper.push([p.x, p.y, p.z]);
    }
    for (let j = 0; j < sides && i; j++) {
      const k = (j + 1) % sides;
      const color = [0x9a5447, 0x7e4042, 0x673745, 0x9e544a, 0xb66b4b][j % 5];
      m.triangle(lower[j], lower[k], upper[j], color);
      m.triangle(upper[j], lower[k], upper[k], color, 0.95);
    }
    lower = upper;
  }
}

// Tapered wisteria sprays with layers of folded petals and glowing pendants.
function spray(m: Facets, x: number, y: number, z: number, length: number, colors: number[]): void {
  const n = Math.ceil(length / 5);
  for (let i = 0; i < n; i++) {
    const t = i / n,
      r = 7 - 5 * t,
      h = y - length * t;
    const center: Point = [x, h + 3, z];
    const color = colors[Math.floor(t * 4) + 1];
    for (let j = 0; j < 4; j++) {
      const a = i * 2.4 + (j * TAU) / 4;
      const dx = r * Math.cos(a),
        dz = r * Math.sin(a);
      const tip: Point = [x + dx, h - r, z + dz];
      m.triangle(center, [x + 0.63 * dz, h - 2, z - 0.63 * dx], tip, color, 1.35);
      m.triangle(center, tip, [x - 0.63 * dz, h - 2, z + 0.63 * dx], color);
    }
  }
  const h = y - length;
  m.loft(
    5,
    [
      [h - 4, 0.1, 0.1, x, z],
      [h + 1, 2.6, 2.6, x, z],
      [h + 6, 0, 0, x, z],
    ],
    colors[5],
  );
}

function makeTree(index: number, far: boolean): Facets {
  const m = new Facets();
  const colors = PALETTES[index];
  const random = createRandom(614 + index);
  const detail = createRandom(2571 + index);
  limb(
    m,
    [
      [0, -8, 0],
      [0, 12, 0],
      [-4, 40, 1],
      [3, 68, 4],
      [5, 103, -4],
      [-11, 146, 0],
      [0, 207, 0],
    ],
    [27, 20, 15, 19, 15, 11, 4],
    far ? 6 : 13,
  );

  if (!far) {
    for (let i = 0; i < 9; i++) {
      const a = (i * TAU) / 9;
      const [x, , z] = round(a, 25, 0);
      m.loft(
        6,
        [
          [-4, 11, 10, x, z],
          [5, 8, 7, x * 0.8, z * 0.8],
          [23, 6, 6, x * 0.63 - 2, z * 0.63],
          [42, 1, 1, x * 0.44 - 4, z * 0.44],
        ],
        i % 2 ? 0x934541 : 0xba6a43,
      );
      m.crown(x, 2, z, 10, 7, i % 2 ? 0x137468 : 0x529141);
      m.crown(x, 7, z, 6, 4, colors[3], true);
    }
  }

  // The same branching pattern and colour bands continue into the distant silhouette.
  for (let tier = 0; tier < 3; tier++) {
    const count = [9, 5, 1][tier];
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.18 * random()) * TAU) / count + tier;
      const reach = [88, 49, 0][tier] + random() * 7;
      const y = [146, 179, 208][tier] + 12 * Math.sin(i * 2 + index);
      const [x, , z] = round(a, reach, y);
      const r = 47 + random() * 9;
      const color = colors[tier + 1 + (i % 2)];
      if (tier < 2) {
        const start = tier ? 104 : 57 + (i % 3) * 6;
        limb(
          m,
          [[3, start, 0], round(a - 0.35, reach * 0.36, start + 32), round(a - 0.09, reach * 0.82, y - 39), [x, y, z]],
          [12, 10, 6, 3],
          far ? 4 : 7,
        );
      }
      m.crown(x, y, z, r, 39, color, far);
      if (far) continue;
      m.crown(x, y - 16, z, r * 0.88, 25, colors[tier]);
      for (let j = 0; j < 7; j++) {
        const [dx, , dz] = round(a + (TAU * j) / 7, 0.76 * r, 0);
        const h = y + detail() * 31 - 16;
        const shade = h < y ? color : colors[tier + 2];
        m.crown(x + dx, h, z + dz, 14 + 10 * detail(), 18, shade);
        m.crown(x + dx, h + 13, z + dz, 11, 9, colors[tier + 2], true);
      }
      if (!tier) {
        for (let j = -1; j <= 1; j++) {
          const [dx, , dz] = round(a + j * 0.6, 31, 0);
          spray(m, x + dx, y - 12, z + dz, 35 + 35 * detail(), colors);
        }
      }
    }
  }
  return m;
}

export function createTrees({ scene, camera, shadows }: MapContext, terrain: Terrain): void {
  const material = new StandardMaterial("orchard", scene);
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  material.specularColor.setAll(0.018);
  material.emissiveColor.set(0.078, 0.046, 0.078);
  const cut = new Plane(0, 1, 0, -10000);
  material.clipPlane = cut;
  const batches = PALETTES.map((_, i) => {
    const near = makeTree(i, false).mesh("shelter-tree-" + i, scene);
    shadows.addShadowCaster(near);
    const far = makeTree(i, true).mesh("distant-tree-" + i, scene);
    return { near: new Batch(near, material), far: new Batch(far, material) };
  });
  const trees = TREES.map(({ x, z }, i) => {
    const y = terrain.getHeightAt(x, z);
    const height = 1 + 0.12 * Math.sin(i * 5);
    terrain.addCollisionObstacle({ x, z, radius: TRUNK, minY: y - 8, maxY: y + 76 });
    terrain.addMeteorShelter({
      x,
      z,
      yaw: 0,
      roofHalfWidth: CANOPY,
      roofHalfDepth: CANOPY,
      safeHalfWidth: TREE_RADIUS,
      safeHalfDepth: TREE_RADIUS,
      roofHeight: y + 247 * height,
    });
    return { x, y, z, height, width: 1, depth: 1, yaw: 2.4 * i, batch: batches[i % batches.length] };
  });

  const last = new Vector3(Infinity, 0, 0);
  const eye = last.clone();
  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget();
    if (Vector3.DistanceSquared(last, target) < 1 && Vector3.DistanceSquared(eye, camera.position) < 1) return;
    last.copyFrom(target);
    eye.copyFrom(camera.position);
    const ray = eye.subtract(target);
    const span = Math.max(0.01, ray.x ** 2 + ray.z ** 2);
    let blocked = false;
    for (const tree of trees) {
      const x = tree.x - target.x,
        z = tree.z - target.z;
      const distance = x * x + z * z;
      if (distance > (scene.fogEnd + camera.radius + 160) ** 2) continue;
      if (distance > 1400 ** 2) {
        if ((tree.x - eye.x) * ray.x + (tree.z - eye.z) * ray.z < 0) tree.batch.far.add(tree, 1);
        continue;
      }
      tree.batch.near.add(tree, 1);

      // Test the trunk and the high, broad canopy separately. A low camera can
      // follow the dinosaur under the tree without cutting away its flowers.
      const t = Math.min(1, (x * ray.x + z * ray.z) / span);
      const h = (target.y + ray.y * t - tree.y) / tree.height;
      const clearance = h > 53 ? CANOPY : TRUNK + 12;
      if (t > 0 && (x - ray.x * t) ** 2 + (z - ray.z * t) ** 2 < clearance ** 2) blocked = true;
      const k = (tree.y + 133 * tree.height - target.y) / ray.y;
      if (k > 0 && k < 1 && (x - ray.x * k) ** 2 + (z - ray.z * k) ** 2 < (CANOPY + 15) ** 2) blocked = true;
    }
    ray.normalizeToRef(cut.normal);
    cut.d = -Vector3.Dot(cut.normal, target) - (blocked ? 11 : camera.radius);
    for (const { near, far } of batches) {
      near.upload();
      far.upload();
    }
  });
}
