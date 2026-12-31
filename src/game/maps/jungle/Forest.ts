import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom, fractalNoise, smoothstep } from "../../MapLayout";
import { Batch, type SceneryProp } from "../../Scenery";
import type { Terrain } from "../../Terrain";
import { plantModel, plants, type Plant } from "./ForestModels";
import { JUNGLE_START, plantingSpace } from "./JungleLayout";

type Prop = SceneryProp<Plant>;
const TAU = Math.PI * 2;
const CELL = 320;

function scatter(terrain: Terrain): Prop[] {
  const random = createRandom(0xcebaba);
  const props: Prop[] = [];
  function place(kind: Plant, x: number, z: number, size: number, yaw = random() * TAU): void {
    const y = terrain.getHeightAt(x, z);
    if (y <= 1) return;
    const radius = plants[kind].radius * size;
    const height = size * (0.82 + 0.36 * random());
    if (radius) {
      if (plantingSpace(x, z) < radius ||
        Math.abs(terrain.getHeightAt(x + radius, z) - y) > 0.61 * radius ||
        Math.abs(terrain.getHeightAt(x, z + radius) - y) > 0.61 * radius) return;
      terrain.addCollisionObstacle({ x, z, radius, minY: y - 10, maxY: y + height * plants[kind].height });
    }
    props.push({ kind, x, y, z, yaw, width: size, height, depth: size });
  }

  // Frame the bridge with the palm and leave the mushroom on the left in view.
  const entrance: [Plant, number, number, number, number?][] = [
    ["palm", 113, 94, 0.92, 3.3], ["kapok", 168, 18, 1.1], ["boulder", 92, 16, 0.95],
    ["banana", 68, -41, 0.9], ["banana", 125, 70, 1.3], ["banana", -93, -40, 0.79],
    ["fern", -55, -58, 1.15], ["fern", 49, -51, 1], ["fern", 68, 7, 0.82],
    ["heliconia", 60, -28, 1.12], ["heliconia", -48, -42, 1], ["heliconia", 53, 71, 0.77],
    ["grass", 38, 18, 0.82], ["grass", -32, 26, 0.9], ["grass", -51, -18, 1],
    ["fern", -61, 99, 0.83], ["banana", 96, 130, 0.8], ["fern", 61, 115, 1.23],
  ];
  for (const [kind, dx, dz, size, yaw] of entrance) {
    place(kind, JUNGLE_START.x + dx, JUNGLE_START.z + dz, size, yaw);
  }

  // One trunk or boulder per jittered parcel keeps the forest navigable.
  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  for (let i = minX - 900; i < maxX + 900; i += 90) {
    for (let j = minZ - 900; j < maxZ + 900; j += 90) {
      const x = i + 20 + random() * 50;
      const z = j + 20 + random() * 50;
      if (Math.abs(x - JUNGLE_START.x) < 205 && Math.abs(z - JUNGLE_START.z) < 171) continue;
      const grove = smoothstep(0.25, 0.68, fractalNoise(x / 540, z / 540, 3));
      if (random() > 0.5 + 0.48 * grove) continue;
      const kind = random() < 0.2 ? "boulder" : random() < grove * 0.69 ? "kapok" : "palm";
      place(kind, x, z, 0.68 + 0.78 * random() ** 1.5);
    }
  }
  return props;
}

// Seed small clearings and tangled patches independently of the order visited.
// Keep only nearby cells of the walk-through lower storey in memory.
function undergrowth(terrain: Terrain, i: number, j: number): Prop[] {
  const random = createRandom(0x601efe ^ (i * 100 + j));
  const props: Prop[] = [];
  for (let n = 0; n < 117; n++) {
    const x = (i + random()) * CELL;
    const z = (j + random()) * CELL;
    const clearance = plantingSpace(x, z);
    if (clearance < 2) continue;
    const roll = random();
    const kind = roll < 0.16 && clearance > 20 ? "banana" :
      roll < 0.39 ? "fern" : roll < 0.48 ? "heliconia" : "grass";
    const width = 0.54 + random() * 0.87;
    const y = terrain.getHeightAt(x, z);
    if (y < 1) continue;
    props.push({ kind, x, y, z, yaw: random() * TAU, width, height: width, depth: width });
  }
  return props;
}

export function createForest({ scene, camera, shadows }: MapContext, terrain: Terrain): void {
  const props = scatter(terrain);
  const cells = new Map<number, Prop[]>();
  const leaves = new StandardMaterial("wet-leaves", scene);
  leaves.specularColor.setAll(0.04);
  leaves.backFaceCulling = false;
  leaves.twoSidedLighting = true;
  const faded = leaves.clone("cutaway-leaves");
  faded.alpha = 0.11;
  const near = new Map<Plant, Batch>();
  const far = new Map<Plant, Batch>();
  const cutaway = new Map<Plant, Batch>();
  for (const kind of Object.keys(plants) as Plant[]) {
    const model = plantModel(kind);
    const mesh = model.mesh("jungle-" + kind, scene);
    near.set(kind, new Batch(mesh, leaves));
    if (plants[kind].radius || kind === "banana") {
      shadows.addShadowCaster(mesh);
      cutaway.set(kind, new Batch(model.mesh(kind + "-cutaway", scene), faded));
    }
    if (plants[kind].radius) {
      far.set(kind, new Batch(plantModel(kind, true).mesh("distant-" + kind, scene), leaves));
    }
  }

  const previous = new Vector3(Infinity, 0, 0);
  const lastEye = previous.clone();
  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget(), eye = camera.position;
    if (Vector3.DistanceSquared(previous, target) < 4 && Vector3.DistanceSquared(lastEye, eye) < 4) return;
    previous.copyFrom(target);
    lastEye.copyFrom(eye);
    const ray = eye.subtract(target);
    const lengthSquared = Math.max(0.01, ray.x ** 2 + ray.z ** 2);

    function draw(p: Prop): void {
      const dx = p.x - target.x, dz = p.z - target.z;
      const d2 = dx * dx + dz * dz;
      const shape = plants[p.kind];
      if (d2 > 670 ** 2) {
        if (!shape.radius || d2 > (scene.fogEnd + 180) ** 2) return;
        if ((p.x - eye.x) * ray.x + (p.z - eye.z) * ray.z > 0) return;
        far.get(p.kind)!.add(p, 1);
        return;
      }
      // Peel back leaves and trunks between the orbit camera and the player.
      let batch = near.get(p.kind)!;
      if (cutaway.has(p.kind)) {
        const t = Math.min(1, (dx * ray.x + dz * ray.z) / lengthSquared);
        const h = (target.y + t * ray.y - p.y) / p.height;
        const spread = p.kind === "banana" ? 27 : h > 0.47 * shape.height && p.kind !== "boulder" ?
          74 : shape.radius + 4;
        if (t > 0 && h < shape.height + 8 &&
          (dx - t * ray.x) ** 2 + (dz - t * ray.z) ** 2 < (spread * p.width + 7) ** 2) {
          batch = cutaway.get(p.kind)!;
        }
      }
      batch.add(p, shape.radius ? 1 : 1 - smoothstep(380, 630, Math.sqrt(d2)));
    }

    for (const prop of props) draw(prop);
    const cx = Math.floor(target.x / CELL), cz = Math.floor(target.z / CELL);
    for (let i = cx - 2; i <= cx + 2; i++) {
      for (let j = cz - 2; j <= cz + 2; j++) {
        const key = i * 100 + j;
        if (!cells.has(key)) cells.set(key, undergrowth(terrain, i, j));
        for (const prop of cells.get(key)!) draw(prop);
      }
    }
    for (const key of cells.keys()) {
      const i = Math.round(key / 100), j = key - i * 100;
      if (Math.abs(cx - i) > 2 || Math.abs(cz - j) > 2) cells.delete(key);
    }
    for (const batches of [near, far, cutaway]) {
      for (const batch of batches.values()) batch.upload();
    }
  });
}
