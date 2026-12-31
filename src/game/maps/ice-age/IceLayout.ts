import { fractalNoise, mix, PLAYABLE_BOUNDS, smoothstep } from "../../MapLayout";

export const ICE_START = { x: 1880, z: 860, yaw: 0.22 };

export const IGLOOS = [
  { x: 1760, z: 1230, yaw: -0.31 },
  { x: 3350, z: 870, yaw: 1.1 },
  { x: -1120, z: 670, yaw: 1.4 },
  { x: 6170, z: 1260, yaw: -0.8 },
  { x: -3610, z: 2900, yaw: 0.3 },
  { x: 7910, z: 3450, yaw: 0.82 },
  { x: 2910, z: 4040, yaw: 0.74 },
  { x: 190, z: 3720, yaw: 0.65 },
  { x: 5430, z: 4450, yaw: -0.22 },
  { x: -3080, z: 6200, yaw: -1.3 },
  { x: -70, z: 7980, yaw: -0.37 },
  { x: 3590, z: 6910, yaw: 0.96 },
  { x: 7410, z: 7740, yaw: 0.4 },
  { x: -3380, z: -2580, yaw: -0.47 },
  { x: 430, z: -3310, yaw: -1.03 },
  { x: 2210, z: -1330, yaw: 0.24 },
  { x: 4290, z: -3200, yaw: 0.82 },
  { x: 7760, z: -2070, yaw: -0.27 },
];

const center = (PLAYABLE_BOUNDS.maxX + PLAYABLE_BOUNDS.minX) / 2;
export const RIFTS = [
  { x: center, south: 1680, north: 3710, halfWidth: 142, depth: 265, drift: 0.2 },
  { x: -390, south: 1100, north: 3150, halfWidth: 115, depth: 180, drift: -0.33 },
  { x: 4930, south: 1490, north: 3830, halfWidth: 160, depth: 228, drift: -0.22 },
];

type Rift = typeof RIFTS[number];

export function riftAxis(rift: Rift, z: number): number {
  const d = z - center;
  return rift.x + d * rift.drift + 63 * Math.sin(d / 171) + 19 * Math.sin(d / 54);
}

// The trail follows the frozen river to the rim, then continues up the far ramp.
function riverX(z: number): number {
  const d = z - ICE_START.z;
  const approach = ICE_START.x + 0.22 * d + 0.00012 * d * d;
  if (z < 0) return 1790 + 500 * Math.sin(z / 610);
  if (z < 1600) return approach;
  if (z < 3710) return riftAxis(RIFTS[0], z);
  return 2600 + 600 * Math.sin((z - 3710) / 730);
}

function nearbySite(x: number, z: number) {
  return IGLOOS.find(site => Math.abs(x - site.x) < 440 && Math.abs(z - site.z) < 440);
}

export function isClearZone(x: number, z: number): boolean {
  if (Math.abs(x - riverX(z)) < 98 || Math.hypot(x - ICE_START.x, z - ICE_START.z) < 235) return true;
  const site = nearbySite(x, z);
  if (site && Math.hypot(x - site.x, z - site.z) < 230) return true;
  return RIFTS.some(rift => z > rift.south - 160 && z < rift.north + 160 &&
    Math.abs(x - riftAxis(rift, z)) < rift.halfWidth + 105);
}

function snowHills(x: number, z: number): number {
  const ridge = fractalNoise(x / 1490 + 3, z / 1170 - 5, 4);
  const drift = fractalNoise(x / 340, z / 450 + 11, 3);
  const hills = 530 * ridge ** 2.6 + 62 * drift - 58;
  const { minX, maxX, minZ, maxZ } = PLAYABLE_BOUNDS;
  const edge = Math.max(minX - x, x - maxX, minZ - z, z - maxZ);
  const mountains = smoothstep(-460, 1360, edge) * (180 + 690 * ridge + 200 * drift);
  const valley = 1 - smoothstep(850, 2250, Math.abs(z - center));
  return mix(hills, 43 + 48 * (drift - 0.5), valley) + mountains;
}

const benches = new Map(IGLOOS.map(site => [
  site, site === IGLOOS[0] ? 40 : snowHills(site.x, site.z),
]));

// Glacial front cut by three narrow channels. Depth tapers independently of
// width so the uphill end of every channel is a walkable snow ramp.
export function iceHeight(x: number, z: number): number {
  const site = nearbySite(x, z);
  const spawnDistance = Math.hypot(x - ICE_START.x, z - ICE_START.z);
  const base = mix(90, snowHills(x, z), smoothstep(125, 620, spawnDistance));
  if (site) {
    const distance = Math.hypot(x - site.x, z - site.z);
    if (distance < 360) return mix(benches.get(site)!, base, smoothstep(220, 360, distance));
  }
  if (z < 1000 || z > 3870 || x < -2900 || x > 7360) {
    return base;
  }
  const nearest = x < 900 ? RIFTS[1] : x > 3600 ? RIFTS[2] : RIFTS[0];
  const distance = Math.abs(x - riftAxis(nearest, z));
  const lip = nearest.halfWidth + 15 * Math.sin(z / 66) + 9 * Math.sin(z / 29);
  const channel = 1 - smoothstep(lip, lip + 40, distance);
  const ramp = smoothstep(nearest.south, nearest.south + 45, z)
    * (1 - smoothstep(nearest.north - 720, nearest.north, z));
  const floor = mix(base, 38 - nearest.depth, channel * ramp);

  const edge = Math.abs(z - center - 110 * Math.sin(x / 390) - 39 * Math.sin(x / 53));
  const front = 1 - smoothstep(285, 440, edge);
  const ends = 1 - smoothstep(3920, 5100, Math.abs(x - center));
  const gap = smoothstep(lip + 120, lip + 245, distance);
  const towers = fractalNoise(x / 168, z / 207, 3);
  return floor + front * ends * gap * (197 + 330 * towers + 43 * Math.sin(x / 41));
}

export function writeIceColor(
  colors: Float32Array, offset: number, x: number, z: number, height: number, normalY: number,
): void {
  const grain = fractalNoise(x / 104, z / 130, 2);
  const shadow = 1 - smoothstep(0.42, 0.95, normalY);
  const channel = 1 - smoothstep(26, 95, Math.abs(x - riverX(z)) + 33 * (grain - 0.5));
  const deep = 1 - smoothstep(-200, 21, height);
  const ice = Math.max(shadow, deep * 0.72, channel * 0.32);
  const striation = Math.sin(x / 17 + z / 65) * 0.06 + grain * 0.14;
  const snow = 0.88 + 0.12 * grain + 0.08 * Math.sin(z / 225 + x / 174);
  colors[offset] = mix(0.81 * snow, 0.07 + striation, ice);
  colors[offset + 1] = mix(0.87 * snow, 0.68 + striation - deep * 0.22, ice);
  colors[offset + 2] = mix(0.9 * snow, 0.88 + striation, ice);
  colors[offset + 3] = 1;
}
