import { createRandom, fractalNoise, mix, PLAYABLE_BOUNDS, smoothstep } from "../../MapLayout";

const { minX, maxX, minZ, maxZ } = PLAYABLE_BOUNDS;
export const TEMPLE = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, y: 36 };
export const JUNGLE_START = { x: TEMPLE.x, z: TEMPLE.z - 860, yaw: 0 };

interface River {
  // For eastbound rivers t is world X. For southbound rivers it is Z.
  east: boolean;
  axis(t: number): number;
  width: number;
  crossings: number[];
}

const rivers: River[] = [
  {
    east: true, width: 104,
    axis(x) {
      const d = x - TEMPLE.x;
      return TEMPLE.z - 560 + (425 * Math.sin(d / 715) - 96 * Math.sin(d / 188))
        * smoothstep(135, 1120, Math.abs(d));
    },
    crossings: [-3860, -2180, 410, TEMPLE.x, 3920, 6730, 8280],
  },
  {
    east: false, width: 76,
    axis: z => -930 + 380 * Math.sin(z / 592) + 102 * Math.cos(z / 194),
    crossings: [-3840, -2170, -500, 2800, 4560, 6350, 8170],
  },
  {
    east: false, width: 93,
    axis: z => 5300 + 495 * Math.cos(z / 767) + 150 * Math.sin(z / 241),
    crossings: [-3710, -1980, -310, 3290, 5210, 7120, 8590],
  },
];

export const LOGS = rivers.flatMap(river => river.crossings.map(t => ({
  x: river.east ? t : river.axis(t),
  z: river.east ? river.axis(t) : t,
  alongZ: river.east,
  halfLength: river.width + 120,
})));

export const LOG_RADIUS = 34;
export const LOG_AXIS_Y = -10;

function crossingAt(x: number, z: number, margin: number) {
  for (const log of LOGS) {
    const dx = Math.abs(x - log.x);
    const dz = Math.abs(z - log.z);
    if ((log.alongZ ? dx : dz) <= LOG_RADIUS + margin &&
        (log.alongZ ? dz : dx) <= log.halfLength + margin) return log;
  }
}

export function onLog(x: number, z: number, margin = 0): boolean {
  return !!crossingAt(x, z, margin);
}

// Match the circular section of the fallen trunk. The ends sink into both banks.
export function logHeight(x: number, z: number): number {
  const log = crossingAt(x, z, 0);
  if (!log) return -Infinity;
  const side = log.alongZ ? x - log.x : z - log.z;
  return LOG_AXIS_Y + Math.sqrt(Math.max(0, LOG_RADIUS ** 2 - side ** 2));
}

// Straighten only the short stretch under each trunk, so both ends always have a landing.
export function riverDistance(x: number, z: number): number {
  let nearest = Infinity;
  for (const river of rivers) {
    const t = river.east ? x : z;
    const across = river.east ? z : x;
    const axis = river.axis(t);
    if (Math.abs(across - axis) > 1100) continue;
    let distance = Math.abs(across - axis) - river.width - 20 * Math.sin(t / 132) - 11 * Math.cos(t / 58);
    for (const crossing of river.crossings) {
      const d = Math.abs(t - crossing);
      if (d >= 250) continue;
      distance = mix(Math.abs(across - river.axis(crossing)) - river.width, distance, smoothstep(65, 250, d));
      break;
    }
    nearest = Math.min(nearest, distance);
  }
  return nearest;
}

function hills(x: number, z: number): number {
  const ridge = fractalNoise(x / 936 + 20, z / 1120, 4);
  const hill = 19 + 235 * ridge ** 2.55 + 32 * fractalNoise(x / 280, z / 320, 3);
  const edge = Math.max(minX - x, x - maxX, minZ - z, z - maxZ);
  return hill + smoothstep(-330, 1110, edge) * (225 + ridge * 610);
}

function mushrooms() {
  const sites = [{ x: JUNGLE_START.x - 123, z: JUNGLE_START.z + 70, y: 42 }];
  const random = createRandom(32611);
  const step = (maxX - minX) / 7;
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < 7; j++) {
      if (i === 3 && j === 3) continue;
      for (let attempt = 0; attempt < 20; attempt++) {
        const x = Math.round(minX + step * (i + 0.16 + random() * 0.68));
        const z = Math.round(minZ + step * (j + 0.16 + random() * 0.68));
        if (riverDistance(x, z) < 330 || Math.hypot(x - JUNGLE_START.x, z - JUNGLE_START.z) < 860) continue;
        sites.push({ x, z, y: hills(x, z) });
        break;
      }
    }
  }
  return sites;
}

export const MUSHROOMS = mushrooms();
export const CAP_RADIUS = 86;
const plazaDistance = (x: number, z: number) => Math.max(Math.abs(x - TEMPLE.x), Math.abs(z - TEMPLE.z));

export function jungleHeight(x: number, z: number): number {
  const plaza = plazaDistance(x, z);
  if (plaza < 340) return TEMPLE.y;
  const bank = riverDistance(x, z);
  if (bank <= 0) return -6.5 * smoothstep(0, 62, -bank);
  // The river is fordable. Shallows and tapered banks keep players from getting stuck.
  let y = mix(Math.min(36, bank * 0.29), hills(x, z), smoothstep(120, 510, bank));
  const spawn = Math.hypot(x - JUNGLE_START.x, z - JUNGLE_START.z);
  y = mix(56, y, smoothstep(24, 183, spawn));
  for (const site of MUSHROOMS) {
    if (Math.abs(x - site.x) > 280 || Math.abs(z - site.z) > 280) continue;
    const radius = Math.hypot(x - site.x, z - site.z);
    y = mix(site.y, y, smoothstep(94, site === MUSHROOMS[0] ? 145 : 280, radius));
  }
  return mix(TEMPLE.y, y, smoothstep(340, 440, plaza));
}

export function plantingSpace(x: number, z: number): number {
  let room = Math.min(plazaDistance(x, z) - 298, riverDistance(x, z) - 10);
  if (z > JUNGLE_START.z - 300 && z < TEMPLE.z) {
    room = Math.min(room, Math.abs(x - TEMPLE.x) - 55 - Math.max(z - JUNGLE_START.z, 0) * 0.09);
  }
  if (room < 0) return 0;
  for (const site of MUSHROOMS) {
    if (Math.abs(x - site.x) < 300 && Math.abs(z - site.z) < 300) {
      room = Math.min(room, Math.hypot(x - site.x, z - site.z) - CAP_RADIUS - 5);
    }
  }
  for (const log of LOGS) {
    const dx = Math.abs(x - log.x), dz = Math.abs(z - log.z);
    room = Math.min(room, Math.max((log.alongZ ? dx : dz) - 48, (log.alongZ ? dz : dx) - log.halfLength - 65));
  }
  return room;
}

export function writeSoil(
  colors: Float32Array, offset: number, x: number, z: number, y: number, normalY: number,
): void {
  const noise = fractalNoise(x / 105, z / 130, 3);
  const trail = z < TEMPLE.z && z > JUNGLE_START.z - 310
    ? 1 - smoothstep(8, 54, Math.abs(x - TEMPLE.x + 34 * (noise - 0.5))) : 0;
  const earth = Math.max(trail, 1 - smoothstep(1, 11, y), smoothstep(0.61, 0.85, noise));
  const stone = smoothstep(0.06, 0.21, 1 - normalY);
  const light = 0.64 + noise * 0.58 + fractalNoise(x / 390, z / 283, 2) * 0.26;
  colors[offset] = mix(mix(0.21, 0.54, earth), 0.3, stone) * light;
  colors[offset + 1] = mix(mix(0.46, 0.36, earth), 0.37, stone) * light;
  colors[offset + 2] = mix(mix(0.17, 0.19, earth), 0.31, stone) * light;
  colors[offset + 3] = 1;
}

// Length along the channel and offset from its centre, for the current texture.
export function riverCoordinates(x: number, z: number): [number, number] {
  let u = 0, v = Infinity;
  for (const river of rivers) {
    const t = river.east ? x : z;
    const side = (river.east ? z : x) - river.axis(t);
    if (Math.abs(side) < Math.abs(v)) {
      u = river.east ? t : -t;
      v = side;
    }
  }
  return [u, v];
}
