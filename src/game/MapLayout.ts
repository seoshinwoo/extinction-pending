export type MapId = "volcano" | "ice-age" | "desert";

export interface MapBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

// Retain the upper-right three-by-three cells of the original map.
export const PLAYABLE_BOUNDS: MapBounds = {
  minX: -4_500,
  maxX: 9_000,
  minZ: -4_500,
  maxZ: 9_000,
};

export const PLAYER_START_POSITION = { x: -3_500, z: -3_500 } as const;
export const VOLCANO_POSITION = { x: 5_500, z: 5_500 } as const;

export const UFO_POSITION = { x: 6_933, z: 7_267 } as const;

interface MammothSpawnPoint {
  x: number;
  z: number;
}

/**
 * Two early, three middle, and five late encounters make the herd visibly
 * denser toward the volcano without placing any mammoth in the UFO arena.
 */
export const MAMMOTH_SPAWN_POINTS = [
  { x: -2_250, z: -3_650 },
  { x: -3_778, z: -2_222 },

  { x: -401, z: -2_099 },
  { x: -460, z: 460 },
  { x: 997, z: 503 },

  { x: 295, z: 2_205 },
  { x: 2_457, z: 1_043 },
  { x: 1_913, z: 2_337 },
  { x: 2_924, z: 2_076 },
  { x: 2_114, z: 3_386 },
] as const satisfies readonly MammothSpawnPoint[];

interface MeteorShelterConfiguration {
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

export const METEOR_SHELTER_CONFIGURATIONS: readonly MeteorShelterConfiguration[] = [
  { x: -3_940, z: -2_820, yaw: 0.62, scale: 1.08 },
  { x: -1_350, z: -3_980, yaw: 2.14, scale: 0.92 },
  { x: -2_050, z: -1_650, yaw: 0.18, scale: 1.16 },
  { x: 850, z: -3_550, yaw: 2.72, scale: 0.88 },
  { x: 1_350, z: 250, yaw: 0.82, scale: 1.04 },
  { x: -4_080, z: 2_450, yaw: 1.72, scale: 1.22 },
  { x: 400, z: 5_150, yaw: 2.3, scale: 0.96 },
  { x: 6_450, z: -2_750, yaw: 0.34, scale: 1.12 },
  { x: 7_500, z: 1_450, yaw: 2.86, scale: 0.9 },
] as const;

export function fractalNoise(x: number, z: number, octaves: number): number {
  let amplitude = 0.5;
  let frequency = 1;
  let value = 0;
  let normalization = 0;

  for (let octave = 0; octave < octaves; octave += 1) {
    value += valueNoise(x * frequency, z * frequency) * amplitude;
    normalization += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }

  return value / normalization;
}

function valueNoise(x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smootherStep(x - x0);
  const tz = smootherStep(z - z0);
  const top = mix(hash2D(x0, z0), hash2D(x0 + 1, z0), tx);
  const bottom = mix(hash2D(x0, z0 + 1), hash2D(x0 + 1, z0 + 1), tx);
  return mix(top, bottom, tz);
}

function hash2D(x: number, z: number): number {
  let hash = Math.imul(x, 374_761_393) + Math.imul(z, 668_265_263);
  hash = Math.imul(hash ^ (hash >>> 13), 1_274_126_177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4_294_967_295;
}

function smootherStep(value: number): number {
  return value * value * value * (value * (value * 6 - 15) + 10);
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const normalized = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return normalized * normalized * (3 - 2 * normalized);
}

export function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export function createRandom(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

type Point = readonly [number, number];
interface Segment {
  x: number;
  z: number;
  dx: number;
  dz: number;
  lengthSquared: number;
}

// Shared by the ground palette and placement. The two passes split at the
// foothills and meet again behind the volcano, at the landing site.
const trailCells = new Map<number, Segment[]>();
const CELL = 512;
const start: Point = [PLAYER_START_POSITION.x, PLAYER_START_POSITION.z];
const mammoths: Point[] = MAMMOTH_SPAWN_POINTS.map(({ x, z }) => [x, z]);
const mouths: Point[] = METEOR_SHELTER_CONFIGURATIONS.map(({ x, z, yaw }) => [
  x - Math.sin(yaw) * 132,
  z - Math.cos(yaw) * 132,
]);

// Short Catmull-Rom spans pass through the encounter points. Sample only
// once at startup; queries below use the segments in the local cell.
function trail(...points: Point[]): void {
  for (let i = 1; i < points.length; i++) {
    const a = points[Math.max(0, i - 2)];
    const b = points[i - 1];
    const c = points[i];
    const d = points[Math.min(i + 1, points.length - 1)];
    const count = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 110);
    let previous = b;
    for (let step = 1; step <= count; step++) {
      const t = step / count;
      const interpolate = (k: 0 | 1) =>
        mix(b[k], c[k], t * t * (3 - 2 * t)) +
        0.5 * t * (1 - t) * ((1 - t) * (c[k] - a[k]) - t * (d[k] - b[k]));
      const next: Point = [interpolate(0), interpolate(1)];
      indexSegment(previous, next);
      previous = next;
    }
  }
}

function indexSegment([x, z]: Point, [endX, endZ]: Point): void {
  const dx = endX - x;
  const dz = endZ - z;
  const segment = { x, z, dx, dz, lengthSquared: dx * dx + dz * dz };
  const padding = 280;
  const minX = Math.floor((Math.min(x, endX) - padding) / CELL);
  const maxX = Math.floor((Math.max(x, endX) + padding) / CELL);
  const minZ = Math.floor((Math.min(z, endZ) - padding) / CELL);
  const maxZ = Math.floor((Math.max(z, endZ) + padding) / CELL);
  for (let i = minX; i <= maxX; i++) {
    for (let j = minZ; j <= maxZ; j++) {
      const key = i * 100 + j;
      if (!trailCells.has(key)) trailCells.set(key, []);
      trailCells.get(key)!.push(segment);
    }
  }
}

const fork: Point = [-3190, -3060];
trail(
  [-4340, -4200],
  [-3920, -3840],
  start,
  [-3360, -3390],
  [-3280, -3265],
  fork,
  [-3560, -2950],
  mouths[0],
  [-4020, -2520],
  mammoths[1],
  mouths[2],
  [-1260, -1050],
  mammoths[3],
  [360, 650],
  mammoths[4],
  mammoths[6],
  mammoths[8],
);
trail(fork, [-2760, -3380], mammoths[0], mouths[1], [-980, -3180], mammoths[2], mouths[2]);
trail(
  mammoths[3],
  mammoths[5],
  mammoths[7],
  mammoths[9],
  [1470, 4580],
  [1550, 5740],
  [1980, 6780],
  [3200, 7790],
  [4070, 8410],
  [4970, 8680],
  [5470, 8610],
  [6110, 8440],
  [6470, 8110],
  [UFO_POSITION.x, UFO_POSITION.z],
  [7250, 7275],
  [7560, 6850],
  [8110, 6280],
  [8270, 5590],
  [8390, 4670],
  [8200, 3440],
  [7940, 2740],
  mouths[8],
  [6070, 1350],
  [4270, 1480],
  mammoths[8],
);
trail(
  mouths[1],
  [-680, -4070],
  mouths[3],
  [2300, -2740],
  [3630, -2800],
  [4950, -3290],
  mouths[7],
  [6740, -2830],
  [7110, -1790],
  [6970, 50],
  mouths[8],
);
trail(mouths[3], [1000, -2180], [690, -1090], mouths[4], mammoths[4]);
trail(
  mammoths[1],
  [-4140, -480],
  [-4200, 1200],
  mouths[5],
  [-2850, 3660],
  [-1820, 4790],
  mouths[6],
  [630, 5370],
  [1470, 4580],
);
METEOR_SHELTER_CONFIGURATIONS.forEach(({ x, z }, i) => trail(mouths[i], [x, z]));

export function trailDistance(x: number, z: number): number {
  const segments = trailCells.get(Math.floor(x / CELL) * 100 + Math.floor(z / CELL));
  if (!segments) return 280;
  let closest = 280 * 280;
  for (const s of segments) {
    const dx = x - s.x;
    const dz = z - s.z;
    const t = Math.max(0, Math.min(1, (dx * s.dx + dz * s.dz) / s.lengthSquared));
    closest = Math.min(closest, (dx - t * s.dx) ** 2 + (dz - t * s.dz) ** 2);
  }
  return Math.sqrt(closest);
}

// Terrain colour, species and spacing all follow the same broad moisture bands.
export function woodland(x: number, z: number): number {
  return smoothstep(0.28, 0.73, fractalNoise(x * 0.00094 + 41, z * 0.00094 - 13, 3));
}

export function ashCover(x: number, z: number): number {
  return 1 - smoothstep(3000, 5200, Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z));
}
