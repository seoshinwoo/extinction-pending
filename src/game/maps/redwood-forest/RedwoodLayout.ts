import { fractalNoise, mix, PLAYABLE_BOUNDS, smoothstep } from "../../MapLayout";
import { LOG } from "./FallenTree";

const { minX, maxX, minZ, maxZ } = PLAYABLE_BOUNDS;
export const ELDER = { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 };
export const START = { x: ELDER.x, z: 1190, yaw: 0 };
export const LOOKOUT = { x: LOG.end + 172, z: LOG.z };
type Point = [number, number];

// Ground routes only. The higher crossing has its own support surface.
export const TRAILS: Point[][] = [
  [[2235, 890], [2260, 1080], [START.x, START.z], [2235, 1370],
    [2250, LOG.z], [2250, 1790], [2210, 1840], [2120, 1870],
    [2080, 1940], [2065, 1995], [2015, 2040], [1925, 2060],
    [1855, 2100], [1815, 2175], [1860, 2240], [1940, 2260],
    [1890, 2330], [1790, 2400], [1490, 2510]],
  [[START.x, START.z], [2200, 1310], [2125, 1365], [1960, 1410], [1840, 1520],
    [1820, 1615], [1855, LOG.z], [LOG.start, LOG.z]],
  [[LOG.end, LOG.z], [LOOKOUT.x, LOOKOUT.z], [3260, 1700], [3330, 1850]],
];

export function trailDistance(x: number, z: number): number {
  if (x < 1300 || x > 3500 || z < 750 || z > 2600) return Infinity;
  let best = Infinity;
  for (const path of TRAILS) {
    for (let i = 1; i < path.length; i++) {
      const [u, v] = path[i - 1];
      const dx = path[i][0] - u, dz = path[i][1] - v;
      const t = Math.max(0, Math.min(1, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, (x - u - t * dx) ** 2 + (z - v - t * dz) ** 2);
    }
  }
  return Math.sqrt(best);
}

export function redwoodHeight(x: number, z: number): number {
  const edge = Math.max(minX - x, x - maxX, minZ - z, z - maxZ);
  const ridge = fractalNoise(x / 1340, z / 1210, 4);
  const undulation = fractalNoise(x / 395, z / 355, 3) - 0.5;
  const hills = -45 + 410 * ridge ** 2.25 + 55 * undulation
    + smoothstep(-380, 1380, edge) * (365 + 460 * ridge);
  const dz = Math.abs(z - LOG.z);
  const glade = 1 - smoothstep(880, 1630, Math.max(Math.abs(x - ELDER.x), dz));
  if (glade === 0) return hills;

  const west = LOG.base + LOG.radius + 2;
  const bench = mix(hills, west + undulation * 29, glade);
  const floor = mix(bench, west, 1 - smoothstep(375, 540, Math.hypot(x - ELDER.x, z - ELDER.z)));
  // Keep both landings level over several terrain triangles. The channel
  // crosses the bridge at right angles and rises into the old tree's roots.
  const gorge = smoothstep(LOG.start + 60, 2170, x) * (1 - smoothstep(2350, 2620, x))
    * (1 - smoothstep(74, 325, dz));
  const saddle = mix(floor, west, (1 - smoothstep(65, 210, dz)) * glade);
  const ledges = 125 * undulation * smoothstep(45, 240, dz);
  const hill = smoothstep(2490 + ledges, LOG.end + 20, x) * (1 - smoothstep(LOOKOUT.x + 16, 4210, x))
    * (1 - smoothstep(130, 650 + ledges, dz));
  return mix(saddle - 83 * gorge, west + LOG.rise, hill);
}

export function writeDuff(
  colors: Float32Array, offset: number, x: number, z: number, y: number, normalY: number,
): void {
  const grain = fractalNoise(x / 110, z / 126, 3);
  const canopy = fractalNoise((x + z * 0.46) / 185, z / 95, 3);
  const sun = smoothstep(0.39, 0.71, canopy);
  const trail = 1 - smoothstep(8, 58, trailDistance(x, z) + 24 * (grain - 0.5));
  const moss = (1 - trail) * smoothstep(0.55, 0.78, grain);
  const rock = smoothstep(0.095, 0.3, 1 - normalY);
  const warm = 0.68 + 0.44 * sun + 0.12 * trail + 0.18 * grain;
  const shade = 0.9 + 0.1 * smoothstep(-25, 65, y);
  colors[offset] = mix(0.61 + 0.14 * trail - 0.31 * moss, 0.3, rock) * warm * shade;
  colors[offset + 1] = mix(0.32 + 0.13 * trail + 0.055 * moss, 0.28, rock) * warm * shade;
  colors[offset + 2] = mix(0.195 + 0.05 * trail - 0.06 * moss, 0.31, rock) * warm * shade;
  // The ground stays opaque. Use the fourth vertex channel for trail wear.
  colors[offset + 3] = trail;
}
