import { fractalNoise, mix, PLAYABLE_BOUNDS, smoothstep } from "../../MapLayout";

export const OASIS = {
  x: (PLAYABLE_BOUNDS.minX + PLAYABLE_BOUNDS.maxX) / 2,
  z: (PLAYABLE_BOUNDS.minZ + PLAYABLE_BOUNDS.maxZ) / 2,
};
export const DESERT_START = { x: OASIS.x, z: OASIS.z - 1020, yaw: 0 };
export const FIRST_FOSSIL = { x: DESERT_START.x - 185, z: DESERT_START.z + 215 };

export const CAVES = [
  { x: 2500, z: 1670, yaw: 0.52 },
  { x: 1420, z: 2510, yaw: -1.14 },
  { x: 2910, z: 2950, yaw: 0.81 },
  { x: -3600, z: -3380, yaw: 0.8 },
  { x: -850, z: -2970, yaw: 1.36 },
  { x: 1890, z: -3710, yaw: -0.56 },
  { x: 4700, z: -3080, yaw: -0.15 },
  { x: 7930, z: -3670, yaw: 1.23 },
  { x: -2960, z: -670, yaw: 0.36 },
  { x: -240, z: -320, yaw: 0.94 },
  { x: 2590, z: -925, yaw: -1.23 },
  { x: 5230, z: -230, yaw: -0.73 },
  { x: 6490, z: -780, yaw: 0.15 },
  { x: -3630, z: 2340, yaw: -1.08 },
  { x: -870, z: 2210, yaw: -0.44 },
  { x: 4920, z: 2390, yaw: 1.4 },
  { x: 7870, z: 1730, yaw: 0.8 },
  { x: -3030, z: 4500, yaw: -0.77 },
  { x: -140, z: 5100, yaw: 0.14 },
  { x: 2380, z: 4810, yaw: -0.32 },
  { x: 5390, z: 5200, yaw: 1.2 },
  { x: 7630, z: 4430, yaw: -0.91 },
  { x: -3780, z: 7900, yaw: 1.21 },
  { x: -740, z: 7490, yaw: -0.62 },
  { x: 2060, z: 8090, yaw: 0.28 },
  { x: 4560, z: 7650, yaw: -1.26 },
  { x: 7990, z: 7800, yaw: 0.85 },
];

// The zero contour of the basin is the shoreline. Keep it shallow enough to wade across.
export function shoreDistance(x: number, z: number): number {
  const u = x - OASIS.x;
  const v = z - OASIS.z;
  return Math.hypot(u * 0.69, v + 47 * Math.sin(u / 132)) - 345
    + 31 * Math.cos(v / 62 + u / 119) + 16 * Math.sin(u / 46 - v / 94);
}

function dunes(x: number, z: number): number {
  const u = x - OASIS.x;
  const v = z - OASIS.z;
  const distance = Math.hypot(u, v);
  if (distance < 940) {
    const shore = shoreDistance(x, z);
    if (shore < 180) return -5 + 5 * smoothstep(-90, 0, shore) + 15 * smoothstep(0, 165, shore);
  }

  const warp = fractalNoise(x / 930, z / 800, 3);
  const wind = (x + 0.44 * z + 670 * warp) / 136;
  const ripples = 0.5 + 0.5 * Math.cos(wind + 0.62 * Math.sin(wind));
  const sand = 39 + 81 * warp + 73 * ripples * (1 - warp) + 24 * Math.sin(z / 260 + warp * 4);
  const ridge = fractalNoise(x / 1440 - 5, z / 1220 + 17, 3);
  const plateau = smoothstep(0.58, 0.7, ridge) * 88 + smoothstep(0.68, 0.715, ridge) * 240
    + smoothstep(0.748, 0.787, ridge) * 179;
  const { minX, maxX, minZ, maxZ } = PLAYABLE_BOUNDS;
  const border = smoothstep(-380, 1200, Math.max(minX - x, x - maxX, minZ - z, z - maxZ));
  const hills = sand + plateau + border * (240 + ridge * 530);
  if (distance > 1750) return hills;
  const rim = mix(15, 90 + 12 * Math.sin(wind), smoothstep(180, 658, shoreDistance(x, z)));
  const approach = mix(rim, hills, smoothstep(940, 1750, distance));
  const shelf = Math.hypot(x - FIRST_FOSSIL.x, (z - FIRST_FOSSIL.z) * 1.65);
  return mix(59, approach, smoothstep(155, 295, shelf));
}

// Level each tunnel and its approaches before sampling the terrain mesh.
const sites = CAVES.map(site => ({ ...site, y: dunes(site.x, site.z) }));

export function desertHeight(x: number, z: number): number {
  const base = dunes(x, z);
  for (const site of sites) {
    if (Math.abs(site.x - x) > 400 || Math.abs(site.z - z) > 400) continue;
    const d = Math.hypot(x - site.x, z - site.z);
    return mix(site.y, base, smoothstep(208, 385, d));
  }
  return base;
}

export function sandColor(
  colors: Float32Array, offset: number, x: number, z: number, y: number, normalY: number,
): void {
  const noise = fractalNoise(x / 220, z / 230, 2);
  const light = 0.89 + 0.12 * noise + 0.055 * Math.cos(x / 77 + z / 174 + noise);
  const rock = Math.max(smoothstep(0.12, 0.29, 1 - normalY), smoothstep(195, 290, y));
  const stratum = Math.floor(y / 28 + noise * 0.6);
  const band = stratum % 5 === 0 ? 1.24 : 0.95 + 0.13 * Math.sin(stratum * 72);
  const green = 1 - smoothstep(0.5, 1, Math.abs((y - 9) / 7) + (noise - 0.5) * 1.3);
  const grass = green * smoothstep(0.22, 0.55, noise);
  const sand = 0.69 + 0.085 * Math.sin(x / 126 + z / 233 + noise * 3) + 0.08 * noise;
  colors[offset] = mix(mix(0.99, 0.8 * band, rock), 0.5, grass) * light;
  colors[offset + 1] = mix(mix(sand, 0.36 * band, rock), 0.71, grass) * light;
  colors[offset + 2] = mix(mix(sand - 0.34, 0.22 * band, rock), 0.23, grass) * light;
  colors[offset + 3] = 1;
}
