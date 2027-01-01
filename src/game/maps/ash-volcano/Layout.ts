import { fractalNoise, mix, PLAYABLE_BOUNDS, smoothstep } from "../../MapLayout";
import { TERRAIN_GRID_STEP } from "../../Terrain";
import { VOLCANO_POSITION } from "../volcano/VolcanoLayout";

export { VOLCANO_POSITION };
export const START = { x: 1600, z: -3200, yaw: 0.29 };

export function routeX(z: number): number {
  const t = z - START.z;
  return START.x + 0.415 * t + 132 * Math.sin(t / 440) - 54 * Math.sin(t / 240) - 75 * Math.sin(t / 650);
}

export function forestDensity(x: number, z: number): number {
  const groves = smoothstep(0.38, 0.74, fractalNoise(x / 910, z / 820 + 17, 3));
  const belt = 1 - smoothstep(900, 1790, Math.abs(z + 790 + 280 * Math.sin(x / 450)));
  const nearTrail = 1 - smoothstep(200, 1140, Math.abs(x - routeX(z)));
  return Math.max(belt * (0.42 + nearTrail * 0.47), groves * 0.75)
    * smoothstep(2450, 4300, Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z));
}

// Tapered lobes extending the two spillways, with gaps where the surface has
// cooled through. The last few channels are isolated vents around the basin.
type Bank = [x: number, z: number, halfWidth: number];
const flows: Bank[][] = [
  [[3060, 3110, 62], [2520, 2890, 68], [2480, 2470, 88], [3000, 1960, 43],
    [3305, 1820, 56], [3180, 1570, 37], [3210, 1150, 60], [2830, 720, 52], [2050, 690, 5]],
  [[2500, 2600, 56], [1940, 2280, 77], [1660, 1320, 32], [790, 920, 40], [370, 250, 4]],
  [[5570, 2700, 60], [5330, 2240, 72], [4540, 2080, 38], [4340, 1700, 50],
    [3610, 1710, 42], [3470, 1390, 48], [3550, 1090, 50], [3440, 780, 30], [3810, 250, 2]],
  [[4800, 2150, 35], [4250, 2500, 53], [4390, 2940, 3]],
  [[3860, 1590, 28], [3800, 950, 32], [4310, 670, 40], [4690, 80, 3]],
  [[4030, -330, 5], [3680, -780, 41], [3020, -780, 34], [2680, -1240, 48],
    [2820, -1780, 47], [2400, -2050, 32], [2610, -2460, 53], [2020, -2780, 41], [1890, -3030, 3]],
  [[1160, -2670, 3], [1400, -2060, 39], [1010, -1630, 36], [1760, -1240, 5]],
  [[1840, -860, 4], [2160, -570, 31], [1990, -270, 23], [2390, 60, 6]],
  [[3150, 5270, 88], [2230, 4700, 52], [1750, 5170, 36], [840, 5110, 72],
    [-200, 4160, 50], [-900, 4310, 4]],
  [[6840, 3220, 4], [6590, 2250, 65], [7150, 1380, 47], [7120, 860, 3]],
  [[-1920, 2890, 5], [-910, 2120, 52], [-770, 1400, 95], [-1140, 820, 43], [-780, 240, 4]],
];

const { minX, minZ, maxX, maxZ } = PLAYABLE_BOUNDS;
const step = TERRAIN_GRID_STEP;
const stride = 1 + (maxX - minX) / step;
const margin = 145;
const banks = new Float32Array(stride * stride).fill(margin);

// Rasterize just the neighbourhood of each segment once. Heights, glowing
// edges and the surface mesh all use the same samples on the ground grid.
for (const flow of flows) {
  for (let i = 1; i < flow.length; i++) {
    const [ax, az, a] = flow[i - 1];
    const [bx, bz, b] = flow[i];
    const dx = bx - ax, dz = bz - az;
    const reach = margin + Math.max(a, b) + 65;
    const firstX = Math.floor((Math.min(ax, bx) - reach - minX) / step);
    const firstZ = Math.floor((Math.min(az, bz) - reach - minZ) / step);
    for (let row = firstZ; minZ + row * step < Math.max(az, bz) + reach; row++) {
      for (let col = firstX; minX + col * step < Math.max(ax, bx) + reach; col++) {
        const x = minX + col * step, z = minZ + row * step;
        const u = x + 28 * Math.sin(z / 76) + 12 * Math.cos(x / 43) - ax;
        const v = z + 23 * Math.sin(x / 106) + 9 * Math.sin(z / 52) - az;
        const t = Math.max(0, Math.min(1, (u * dx + v * dz) / (dx * dx + dz * dz)));
        const distance = Math.hypot(u - dx * t, v - dz * t) - mix(a, b, t);
        const clear = 52 - Math.abs(x - routeX(z));
        const index = row * stride + col;
        banks[index] = Math.min(banks[index], Math.max(clear, distance));
      }
    }
  }
}

export function lavaDistance(x: number, z: number): number {
  if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) return margin;
  const u = (x - minX) / step, v = (z - minZ) / step;
  const col = Math.floor(u), row = Math.floor(v);
  const index = row * stride + col;
  return mix(mix(banks[index], banks[index + 1], u - col),
    mix(banks[index + stride], banks[index + stride + 1], u - col), v - row);
}

export function basinHeight(x: number, z: number): number {
  const r = Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z);
  const n = fractalNoise(x / 960 + 72, z / 810 + 14, 4);
  const crags = fractalNoise(x / 240, z / 265, 3);
  const rim = Math.max(minX - x, x - maxX, minZ - z, z - maxZ);
  const walls = smoothstep(-360, 1290, rim + n * 350) * (165 + n * 890);
  const ridge = 1 - smoothstep(350, 1780, Math.abs(x - START.x + 0.25 * (z - START.z)));
  const overlook = ridge * (1 - smoothstep(-65, 1060, z - START.z + 0.15 * (x - START.x)));
  const trail = 1 - smoothstep(50, 430, Math.abs(x - routeX(z)));
  const hills = (n - 0.5) * 245 + (crags - 0.5) * 42 + 72 * smoothstep(0.59, 0.74, n);
  const distance = lavaDistance(x, z);
  const shelf = 1 - smoothstep(1850, 3520, r);
  const channel = 1 - smoothstep(-14, 105, distance);
  // The cone has a flat base. Its radial flows run down to the lower basin.
  const basin = 19 + 206 * (1 - smoothstep(1750, 5650, r))
    + hills * (1 - 0.77 * trail) * (1 - 0.79 * channel) * (1 - 0.91 * shelf);
  return basin + walls + 374 * overlook - 23 * channel;
}
