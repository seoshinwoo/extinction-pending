import { createRandom, fractalNoise, mix, PLAYABLE_BOUNDS, smoothstep } from "../../MapLayout";

const { minX, minZ, maxX, maxZ } = PLAYABLE_BOUNDS;
export const CENTER = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
export const START = { x: CENTER.x, z: CENTER.z - 2900, yaw: 0 };
export const LANDMARK = { x: CENTER.x + 1650, z: CENTER.z + 2670 };
export const TREE_RADIUS = 116;
export const WATER = -360;
export const RIM = 930;
export const ENTRANCE = CENTER.z - 1390;
const FLOOR = WATER + 17;
const TOP = 83;
const shoreZ = CENTER.z - 518;
const TAU = 2 * Math.PI;

export function rimRadius(a: number): number {
  return RIM + 37 * Math.sin(3 * a) + 24 * Math.cos(7 * a) + 10 * Math.sin(13 * a);
}

// The sunken lane winds between flower banks and widens into the south
// entrance. Keep the last straight stretch clear for a direct route in and out.
export function trailX(z: number): number {
  const d = z - START.z;
  const bend = smoothstep(-35, 180, d) * (1 - smoothstep(820, 1490, d));
  return (
    CENTER.x +
    bend * (118 * Math.sin(d / 98) - 39 * Math.cos(d / 62)) +
    215 * Math.sin(d / 340) * smoothstep(80, 500, -d)
  );
}

export function rampX(z: number): number {
  return CENTER.x - 51 * Math.sin(Math.PI * smoothstep(ENTRANCE, shoreZ, z));
}

export function inCavern(x: number, z: number): boolean {
  const dx = x - CENTER.x,
    dz = z - CENTER.z;
  return dx * dx + dz * dz < (RIM + 98) ** 2 || (z >= ENTRANCE && z < CENTER.z && Math.abs(x - rampX(z)) <= 167);
}

export function gully(x: number, z: number): number {
  const west = -1950 + 562 * Math.sin(z / 756) + 183 * Math.cos(z / 239);
  const east = 6400 + 472 * Math.cos(z / 614) - 205 * Math.cos(z / 210);
  const north = 6260 + 505 * Math.sin(x / 723) + 178 * Math.cos(x / 205);
  const distance = Math.min(Math.abs(x - west), Math.abs(x - east), Math.abs(z - north));
  return z < ENTRANCE ? Math.min(distance, Math.abs(x - trailX(z))) : distance;
}

function meadow(x: number, z: number): number {
  const dx = x - CENTER.x,
    dz = z - CENTER.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const ridge = fractalNoise(x / 960 + 8, z / 1030, 3);
  const swell = 14 + 145 * ridge + 30 * Math.sin(x / 467 + z / 501) + 23 * Math.sin(z / 286);
  const edge = Math.max(minX - x, minZ - z, x - maxX, z - maxZ);
  const horizon = 220 * smoothstep(-240, 2380, edge) * (0.46 + ridge);
  const vista = Math.hypot(dx * 0.71, z - START.z);
  const downhill = z - START.z;
  const overlook = 179 - 0.089 * downhill + 5 * Math.sin(dx / 146 - downhill / 136);
  const rolling = mix(overlook, swell, smoothstep(340, 1230, vista));
  const banks = gully(x, z);
  const cut = (18 + 8 * Math.cos(z / 319)) * (1 - smoothstep(26, 83, banks));
  const lane = rolling - cut * (0.32 + 0.68 * smoothstep(320, 650, vista));
  const plateau = Math.max(ENTRANCE - z, Math.abs(dx) - 280, dz);
  return mix(TOP, lane + horizon, Math.min(smoothstep(1080, 1700, dist), smoothstep(0, 330, plateau)));
}

function treeSites() {
  const random = createRandom(843);
  const sites = [{ x: START.x - 385, z: START.z + 304 }];
  for (let ix = 0; ix < 7; ix++) {
    for (let iz = 0; iz < 7; iz++) {
      if (ix === 3 && (iz === 2 || iz === 3)) continue;
      for (let n = 0; n < 30; n++) {
        const x = Math.round(minX + ((maxX - minX) * (ix + 0.16 + 0.68 * random())) / 7);
        const z = Math.round(minZ + ((maxZ - minZ) * (iz + 0.16 + 0.68 * random())) / 7);
        if (
          Math.hypot(x - CENTER.x, z - CENTER.z) < 1580 ||
          gully(x, z) < 260 ||
          Math.hypot(x - LANDMARK.x, z - LANDMARK.z) < 600 ||
          (z > START.z - 550 && z < LANDMARK.z && Math.abs(x - START.x) < 630)
        )
          continue;
        sites.push({ x, z });
        break;
      }
    }
  }
  return sites.map((s) => ({ ...s, y: meadow(s.x, s.z) }));
}
export const TREES = treeSites();

export function shoreRadius(a: number): number {
  return 466 + 24 * Math.sin(a * 4) - 11 * Math.cos(a * 7) + 10 * Math.cos(a * 11);
}

export function islandRadius(a: number): number {
  return 130 + 16 * Math.sin(a * 3) + 8 * Math.sin(a * 8);
}

function cavernHeight(x: number, z: number, r: number): number {
  const a = Math.atan2(z - CENTER.z, x - CENTER.x);
  const rim = rimRadius(a);
  const bank = r - shoreRadius(a);
  const island = islandRadius(a) - r;
  if (island > -28) {
    const height = 32 + 9 * Math.sin(x / 39) + 6 * Math.cos(z / 43);
    return WATER + mix(-6.5, height, smoothstep(-28, 66, island));
  }
  const beach = mix(WATER - 6.5, FLOOR, smoothstep(-24, 69, bank));
  const rise = smoothstep(rim - 166, rim, r);
  const floor = beach + smoothstep(530, 742, r) * (30 + 9 * Math.cos(6 * a));
  const cliff = mix(floor, TOP, rise);
  if (z < ENTRANCE || z > shoreZ + 50) return cliff;
  const width = Math.abs(x - rampX(z));
  // Ease the gradient into both landings without making any section too
  // steep for the shared traversal controller, even on the triangular grid.
  const t = Math.min(1, Math.max(0, (z - ENTRANCE) / (shoreZ - ENTRANCE)));
  const descent = mix(TOP, FLOOR, t - (0.72 * Math.sin(TAU * t)) / TAU);
  return mix(descent, cliff, Math.max(smoothstep(103, 207, width), smoothstep(shoreZ - 20, shoreZ + 50, z)));
}

export function heightAt(x: number, z: number): number {
  const dist = Math.hypot(x - CENTER.x, z - CENTER.z);
  if (dist < 1050 || (z >= ENTRANCE && z < CENTER.z && Math.abs(x - CENTER.x) < 270)) {
    return cavernHeight(x, z, dist);
  }
  const base = meadow(x, z);
  for (const tree of TREES) {
    if (Math.abs(x - tree.x) >= 253 || Math.abs(z - tree.z) >= 253) continue;
    const d = Math.hypot(x - tree.x, z - tree.z);
    return mix(tree.y, base, smoothstep(TREE_RADIUS + 10, 253, d));
  }
  return base;
}

export function flowerCover(x: number, z: number): number {
  const r2 = (x - CENTER.x) ** 2 + (z - CENTER.z) ** 2;
  if (r2 < 1040 ** 2) {
    const a = Math.atan2(z - CENTER.z, x - CENTER.x);
    if (r2 < (rimRadius(a) + 15) ** 2) return 0;
  }
  const width = 29 * smoothstep(5, 175, z - START.z) * (1 - smoothstep(580, 1060, z - START.z));
  let cover = smoothstep(17 + width, 40 + width, gully(x, z));
  if (z > ENTRANCE - 345 && z < CENTER.z) {
    const wide = smoothstep(ENTRANCE - 345, ENTRANCE, z);
    cover *= smoothstep(155 * wide, 210 * wide + 12, Math.abs(x - rampX(z)));
  }
  for (const tree of TREES) {
    if (Math.abs(tree.x - x) > 95 || Math.abs(tree.z - z) > 95) continue;
    cover *= smoothstep(28, 91, Math.hypot(tree.x - x, tree.z - z));
  }
  return cover;
}

export function lupineShare(x: number, z: number): number {
  const dx = x - START.x,
    dz = z - START.z;
  const swath =
    Math.sin(0.022 * dz + 1.2 * Math.sin(0.013 * dx) + 2 * Math.sin((dx + dz) / 227)) +
    0.45 * Math.sin(dx * 0.029 + dz * 0.053);
  const local = fractalNoise(x / 114, z / 93, 2);
  const wave = 0.58 + 0.35 * swath + 0.58 * (local - 0.5);
  return Math.min(0.98, Math.max(0.04, mix(0.51, wave, smoothstep(50, 185, Math.hypot(dx, dz)))));
}
