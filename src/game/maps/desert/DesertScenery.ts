import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom, fractalNoise } from "../../MapLayout";
import { renderScatteredProps, type SceneryProp } from "../../Scenery";
import type { TerrainSurface } from "../../Terrain";
import { CAVES, DESERT_START, FIRST_FOSSIL, OASIS, shoreDistance } from "./DesertLayout";
import { desertModel, type DesertKind, RIB_COUNT, RIB_SPACING, ribSize, shapes } from "./DesertModels";

type Prop = SceneryProp<DesertKind>;

function placeSkeleton(terrain: TerrainSurface, prop: Prop): boolean {
  const { x, y, z, yaw, width } = prop;
  const c = width * Math.cos(yaw), s = width * Math.sin(yaw);
  const parts = [];
  for (let i = 0; i < RIB_COUNT; i++) {
    for (const side of [-1, 1]) {
      if (i === 6 && side === -1) continue;
      const u = (i - 3.5) * RIB_SPACING;
      const v = side * 41 * ribSize(i);
      parts.push([u, v, 7, 47]);
    }
    parts.push([(i - 3.5) * RIB_SPACING, 0, shapes.skeleton.collision, 12]);
  }
  parts.push([115, 0, 25, 41], [149, 0, 15, 22]);
  const bones = parts.map(([u, v, r, h]) => ({
    x: x + c * u + s * v, z: z - s * u + c * v, radius: r * width,
    minY: y - 18 * width, maxY: y + h * width,
  }));
  if (bones.some(b => Math.abs(terrain.getHeightAt(b.x, b.z) - y) > 13 * width)) return false;
  for (const bone of bones) terrain.addCollisionObstacle(bone);
  return true;
}

function scatter(terrain: TerrainSurface): Prop[] {
  const random = createRandom(0xdecaf);
  const props: Prop[] = [];
  const place = (kind: DesertKind, x: number, z: number, size: number, yaw = random() * Math.PI * 2) => {
    const y = terrain.getHeightAt(x, z);
    const shape = shapes[kind];
    if (y < 0 || y > 212) return;
    const width = size;
    const height = kind === "skeleton" ? size : size * (0.85 + 0.35 * random());
    const prop = { kind, x, y, z, width, height, depth: size, yaw };
    if (kind === "skeleton") {
      if (!placeSkeleton(terrain, prop)) return;
    } else if (shape.collision) {
      const radius = shape.collision * size;
      if (Math.abs(terrain.getHeightAt(x + radius, z) - y) > radius * 0.48) return;
      terrain.addCollisionObstacle({ x, z, radius, minY: y - 8, maxY: y + shape.height * height });
    }
    props.push(prop);
  };

  // Leave a clear path to the water and frame the first view between the ribs and arch.
  const { x: sx, z: sz } = DESERT_START;
  const entrance: [DesertKind, number, number, number, number?][] = [
    ["saguaro", -100, -14, 0.93, 0.16], ["agave", -78, -6, 1], ["stones", -51, 6, 1.3],
    ["sandstone", -123, -35, 1.13], ["saguaro", -139, 26, 0.7],
    ["saguaro", 135, 27, 0.84, 0.22], ["agave", 86, 3, 0.9], ["sandstone", 118, -20, 0.82],
    ["tuft", 52, 32, 1.1], ["stones", 49, 25, 0.8], ["tuft", -36, -24, 0.94],
    ["tuft", -73, 24, 1.42], ["agave", 135, -46, 0.81], ["saguaro", 156, 61, 0.66],
  ];
  place("skeleton", FIRST_FOSSIL.x, FIRST_FOSSIL.z, 0.88, 0.13);
  for (const [kind, x, z, size, yaw] of entrance) place(kind, sx + x, sz + z, size, yaw);

  // Groves follow the actual bank, leaving alternating stretches of open beach.
  const palms: { x: number; z: number }[] = [];
  for (let i = 0; i < 1280; i++) {
    const x = OASIS.x + random() * 1500 - 750;
    const z = OASIS.z + random() * 1200 - 600;
    const shore = shoreDistance(x, z);
    if (shore < 6 || shore > 142 || CAVES.some(site => Math.hypot(x - site.x, z - site.z) < 238)) continue;
    const grove = Math.sin(Math.atan2(z - OASIS.z, x - OASIS.x) * 9 + 0.73);
    if (grove > -0.23 && shore > 42 && random() < 0.28 &&
        palms.every(p => Math.hypot(p.x - x, p.z - z) > 58)) {
      palms.push({ x, z });
      place("palm", x, z, 0.78 + random() * 0.66);
      place("reed", x + 8, z + 5, 1.38);
    } else if (random() < 0.73) {
      place(random() < 0.13 ? "sandstone" : "reed", x, z, 0.5 + random() * 1.16);
    }
  }

  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  for (let i = minX; i < maxX; i += 95) {
    for (let j = minZ; j < maxZ; j += 95) {
      const x = i + random() * 95;
      const z = j + random() * 95;
      if (Math.hypot(x - sx, z - sz) < 360 || shoreDistance(x, z) < 170) continue;
      if (CAVES.some(site => Math.abs(x - site.x) < 235 && Math.abs(z - site.z) < 235)) continue;
      const patch = fractalNoise(x / 535, z / 475, 2);
      if (random() < 0.011) {
        place("skeleton", x, z, 0.76 + random() * 0.98);
      } else if (random() < 0.08 + patch * 0.3) {
        const rocky = patch < 0.46;
        place(rocky ? "sandstone" : "saguaro", x, z, 0.53 + random() ** 1.6 * (rocky ? 2 : 0.96));
        if (random() < 0.66) place(rocky ? "stones" : "agave", x + 16, z - 12, 0.53 + random() * 0.77);
      }
      for (let k = 0; k < 2; k++) {
        place(random() < 0.5 ? "stones" : "tuft", x + random() * 55, z + random() * 55, 0.6 + random());
      }
    }
  }
  return props;
}

export function createDesertScenery(scene: Scene, terrain: TerrainSurface, shadows: ShadowGenerator): void {
  renderScatteredProps(scene, shadows, scatter(terrain), shapes, desertModel, "saguaro");
}
