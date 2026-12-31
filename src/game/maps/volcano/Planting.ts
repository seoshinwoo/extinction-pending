import {
  ashCover,
  MAMMOTH_SPAWN_POINTS,
  METEOR_SHELTER_CONFIGURATIONS,
  PLAYER_START_POSITION,
  trailDistance,
  UFO_POSITION,
  VOLCANO_POSITION,
  woodland,
} from "./VolcanoLayout";
import { createRandom, fractalNoise } from "../../MapLayout";
import type { Scenery } from "./VolcanoScenery";
import type { Species } from "../../SceneryModels";
import type { TerrainSurface } from "../../Terrain";

const TAU = 2 * Math.PI;
const CLEARINGS = [
  { ...PLAYER_START_POSITION, radius: 108 },
  { ...UFO_POSITION, radius: 990 },
  ...MAMMOTH_SPAWN_POINTS.map((p) => ({ ...p, radius: 156 })),
  ...METEOR_SHELTER_CONFIGURATIONS.map((p) => ({ ...p, radius: 104 * p.scale })),
];

// Large silhouettes reserve ground independently of their smaller trunk
// colliders. A single spacing pass covers both rock and tree candidates.
class Spacing {
  private static readonly cellSize = 180; // Wider than the largest reserved diameter.
  private cells = new Map<number, { x: number; z: number; radius: number }[]>();

  reserve(x: number, z: number, radius: number): boolean {
    if (
      trailDistance(x, z) < 53 + radius ||
      CLEARINGS.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (radius + p.radius) ** 2)
    )
      return false;
    const i = Math.floor(x / Spacing.cellSize);
    const j = Math.floor(z / Spacing.cellSize);
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) {
        const neighbors = this.cells.get(a * 200 + b);
        if (neighbors?.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (p.radius + radius) ** 2))
          return false;
      }
    }
    const key = i * 200 + j;
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key)!.push({ x, z, radius });
    return true;
  }
}

export function plantLandscape(view: Scenery, terrain: TerrainSurface): void {
  const random = createRandom(0xace915);
  const spacing = new Spacing();
  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;

  function understory(x: number, z: number, distance: number, count: number): void {
    const direction = random() * TAU;
    for (let n = 0; n < count; n++) {
      const a = direction + n * 1.15;
      const d = distance + random() * 10;
      const px = x + d * Math.cos(a);
      const pz = z + d * Math.sin(a);
      if (trailDistance(px, pz) < 39) continue;
      const kind = random() < 0.44 ? "fern" : n === 2 ? "berry" : "bush";
      view.place(kind, px, pz, a, 0.64 + random() * 0.76);
    }
  }

  function tree(kind: Species, x: number, z: number, size: number): void {
    const width = size * (0.89 + random() * 0.21);
    const height = size * (0.91 + random() * 0.19);
    view.place(kind, x, z, random() * TAU, width, height, width);
    const y = terrain.getHeightAt(x, z);
    terrain.addCollisionObstacle({
      x,
      z,
      radius: width * (kind === "cycad" ? 3.4 : 4.3),
      minY: y - 2,
      maxY: y + height * (kind === "cycad" ? 24 : 42),
    });
    if (kind !== "snag") understory(x, z, 9 * width, Math.floor(random() * 3.7));
  }

  function rock(kind: Species, x: number, z: number, r: number, height: number): void {
    const yaw = random() * TAU;
    const depth = r * (0.73 + random() * 0.28);
    const ground = terrain.getHeightAt(x, z);
    view.place(kind, x, z, yaw, r, height, depth);
    terrain.addCollisionObstacle({
      x,
      z,
      radius: (r + depth) * 0.45,
      minY: ground - 3,
      maxY: ground + height,
      walkableTop: kind === "slab",
    });
    if (kind === "moss" || kind === "slab") understory(x, z, r, 2);
  }

  // Frame the opening view down the diagonal valley. Leave the player's
  // initial straight-ahead movement (+Z) and the trail fork open.
  const entrance: [Species, number, number, number][] = [
    ["acacia", -88, -127, 1.23],
    ["cycad", -42, 142, 1.28],
    ["moss", 43, 126, 19],
    ["gold", 104, -158, 1.14],
    ["acacia", 165, 152, 1.62],
    ["cycad", 231, -108, 1.19],
    ["pine", 310, -217, 1.26],
    ["pine", 384, -174, 0.94],
    ["slab", 346, 121, 27],
    ["gold", 456, 204, 1.1],
  ];
  for (const [kind, along, across, size] of entrance) {
    const x = PLAYER_START_POSITION.x + (along + across) * Math.SQRT1_2;
    const z = PLAYER_START_POSITION.z + (along - across) * Math.SQRT1_2;
    if (!spacing.reserve(x, z, 34)) continue;
    if (kind === "moss" || kind === "slab") rock(kind, x, z, size, size * 0.64);
    else tree(kind, x, z, size);
  }

  // One jittered candidate per small parcel. Moist slopes favour continuous
  // stands of trees, drier ground opens up into savanna and stone outcrops.
  const west = minX + 35;
  const east = maxX - 35;
  const south = minZ + 35;
  const north = maxZ - 35;
  for (let i = Math.floor(west / 74); i < Math.ceil(east / 74); i++) {
    for (let j = Math.floor(south / 74); j < Math.ceil(north / 74); j++) {
      const x = (i + random()) * 74;
      const z = (j + random()) * 74;
      if (x < west || x > east || z < south || z > north) continue;
      const woods = woodland(x, z);
      const ash = ashCover(x, z);
      const trail = trailDistance(x, z);
      const exposure = fractalNoise(x / 610 + 11, z / 610 + 24, 2);
      if (random() > 0.23 + woods * 0.58 + (trail < 172 ? 0.22 : 0)) continue;
      const rocky = random() < 0.08 + exposure ** 3 * 0.85 + ash * 0.3;
      const giant = trail > 200 && random() < 0.066;
      const size = giant ? 1.62 + random() * 0.5 : 0.69 + random() * 0.73;
      const spacingRadius = (rocky ? 37 : 31) * size + (1 - woods) * 8;
      if (
        Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z) < 3650 + spacingRadius ||
        !spacing.reserve(x, z, spacingRadius)
      )
        continue;
      if (rocky) {
        const r = (12 + random() * 16) * size;
        const kind = giant
          ? "crag"
          : random() < 0.35
            ? "slab"
            : woods > 0.47 && ash < 0.4
              ? "moss"
              : "boulder";
        const h = kind === "slab" ? 0.39 : giant ? 1.93 : 0.66 + random() * 0.6;
        rock(kind, x, z, r, r * h);
        continue;
      }
      const highland = fractalNoise(x / 1700 - 12, z / 1700 + 30, 2);
      const roll = random();
      const kind =
        roll < ash * 0.83
          ? "snag"
          : highland > 0.56 && roll < 0.84
            ? "pine"
            : roll < 0.19
              ? "gold"
              : roll < 0.46 && !giant
                ? "cycad"
                : "acacia";
      tree(kind, x, z, size);
    }
  }

  // A separate lower layer bridges the open grass and the tree line.
  for (let i = 0; i < 36000; i++) {
    const x = west + random() * (east - west);
    const z = south + random() * (north - south);
    if (
      ashCover(x, z) > 0.8 ||
      trailDistance(x, z) < 49 ||
      METEOR_SHELTER_CONFIGURATIONS.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 75 ** 2)
    )
      continue;
    view.place(random() < 0.55 ? "bush" : "fern", x, z, random() * TAU, 0.6 + random() * 0.85);
  }

  // Sparse, wind-worn outcrops on the outer approaches to the landing
  // site. Keep both the encounter disk and the mountain itself clear.
  for (let i = 0; i < 460; i++) {
    const a = -0.72 + random() * 3.03;
    const r = 2940 + random() * 750;
    const x = VOLCANO_POSITION.x + Math.cos(a) * r;
    const z = VOLCANO_POSITION.z + Math.sin(a) * r;
    const edgeOffset = Math.max(x - maxX, z - maxZ);
    if (edgeOffset < -920 || edgeOffset > -80 || !spacing.reserve(x, z, 62)) continue;
    if (random() < 0.28) tree("snag", x, z, 0.7 + random() * 0.75);
    else rock(random() < 0.22 ? "crag" : "boulder", x, z, 12 + random() * 22, 9 + random() * 35);
  }

  // Overlapping, weathered cliffs behind the traversable slopes.
  for (let side = 0; side < 4; side++) {
    const alongMin = side < 2 ? minZ : minX;
    const alongMax = side < 2 ? maxZ : maxX;
    for (let along = alongMin - 1300; along < alongMax + 1500; along += 140 + random() * 320) {
      const edge = 580 + random() * 710;
      const x = side < 2 ? (side === 0 ? minX - edge : maxX + edge) : along;
      const z = side < 2 ? along : side === 2 ? minZ - edge : maxZ + edge;
      const h = 135 + 550 * fractalNoise(along / 1550, side + 26, 3) ** 2;
      view.place("ridge", x, z, random() * TAU, 245 + random() * 225, h, 310);
    }
  }
}
