import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { Batch, renderScatteredProps, type SceneryProp } from "../../Scenery";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { burntModel, shapes, type Kind } from "./BurntModels";
import { forestDensity, lavaDistance, routeX, START, VOLCANO_POSITION } from "./Layout";

type Site = { x: number; y: number; z: number };
const TAU = Math.PI * 2;

// Pebbles are small enough to walk over. Only populate the nine nearby
// parcels, with stable seeds so retracing a path reveals the same stones.
function scatterGravel({ scene, camera }: MapContext, terrain: Terrain): void {
  const model = new Facets();
  model.loft(5, [[-3, 4, 3], [2, 3.3, 2.7], [3, 1.6, 1.2, -1]], 0x38363b, 0.45);
  model.loft(4, [[-2, 2, 1.6, 5, 2], [1, 1.4, 1.2, 5, 2]], 0x514f55);
  model.loft(4, [[-2, 1, 1, -3, 4], [0.8, 0.8, 0.6, -3, 4]], 0x29292e);
  const material = new StandardMaterial("ash-gravel", scene);
  material.specularColor.setAll(0);
  const batch = new Batch(model.mesh("cinders", scene), material);
  const span = 460;
  let lastX = Infinity, lastZ = Infinity;
  scene.onBeforeRenderObservable.add(() => {
    const p = camera.getTarget();
    const cx = Math.floor(p.x / span), cz = Math.floor(p.z / span);
    if (lastX === cx && lastZ === cz) return;
    lastX = cx;
    lastZ = cz;
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const random = createRandom(30291 + i * 103 + j);
        for (let n = 0; n < 280; n++) {
          const x = (i + random()) * span, z = (j + random()) * span;
          if (lavaDistance(x, z) < 4) continue;
          const size = 0.3 + random() ** 3 * 1.5;
          batch.add({ x, y: terrain.getHeightAt(x, z), z, yaw: random() * TAU,
            width: size, height: size, depth: size }, 1);
        }
      }
    }
    batch.upload();
  });
}

export function createScenery(context: MapContext, terrain: Terrain, volcanoRadius: number): Site[] {
  const props: SceneryProp<Kind>[] = [];
  const smoke: Site[] = [];
  const random = createRandom(761709);
  const probe = new Vector3();

  function clear(x: number, z: number, radius: number, outcrop = false) {
    if (Math.abs(x - routeX(z)) < 55 + radius ||
        lavaDistance(x, z) <= radius) return false;
    // Outcrops can interlock and continue up to the foot of the mountain.
    if (outcrop) return true;
    if (Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z) <= volcanoRadius + radius) return false;
    // Reuse the collision grid so new trunks can't intersect fallen logs.
    probe.set(x, terrain.getHeightAt(x, z), z);
    terrain.resolveCollisions(probe, radius + 2, 32);
    return probe.x === x && probe.z === z;
  }

  function place(kind: Exclude<Kind, "log">, x: number, z: number, size: number, yaw = random() * TAU, outcrop = false): void {
    const shape = shapes[kind];
    const radius = shape.collision * size;
    if (!clear(x, z, radius, outcrop)) return;
    const y = terrain.getHeightAt(x, z);
    const height = size * (0.74 + 0.51 * random());
    props.push({ kind, x, y, z, yaw, width: size, height, depth: size });
    terrain.addCollisionObstacle({ x, z, radius, minY: y - 10 * size, maxY: y + shape.height * height });
  }

  // Follow a contour on slopes. A row of overlapping colliders leaves the
  // space to either side open even at the log's splintered end.
  function log(x: number, z: number, size: number, yaw: number, smoking = false): void {
    const radius = shapes.log.collision * size;
    const center = terrain.getHeightAt(x, z);
    for (let attempt = 0; attempt < 6; attempt++, yaw += Math.PI / 6) {
      const dx = Math.sin(yaw) * size, dz = Math.cos(yaw) * size;
      const trunk = [];
      for (let s = -60; s <= 60; s += 15) {
        const u = x + s * dx, v = z + s * dz;
        if (!clear(u, v, radius)) break;
        const ground = terrain.getHeightAt(u, v);
        if (Math.abs(ground - center) > radius * 0.68) break;
        trunk.push({ x: u, z: v, ground });
      }
      if (trunk.length !== 9) continue;
      const y = Math.min(...trunk.map(t => t.ground)) + size * 2;
      for (const t of trunk) {
        terrain.addCollisionObstacle({ x: t.x, z: t.z, radius, minY: y - radius, maxY: y + 26 * size });
      }
      props.push({ kind: "log", x, y, z, yaw, width: size, height: size, depth: size });
      if (smoking) smoke.push({ x: x - 48 * dx, y: y + 19 * size, z: z - 48 * dz });
      return;
    }
  }

  // Frame the opening vista, leaving a line of sight to the crater.
  const { x, z, yaw } = START;
  place("fork", x - 86, z + 37, 1.17, yaw);
  place("basalt", x - 87, z - 17, 0.78);
  place("basalt", x - 137, z - 28, 1.17);
  place("stump", x + 112, z - 66, 0.88);
  log(x + 118, z + 46, 1.09, yaw + 0.08);
  place("basalt", x + 82, z - 53, 0.49);
  place("snag", x + 212, z + 151, 1.08);
  place("basalt", x + 246, z + 131, 1.77);
  place("snag", x - 172, z + 176, 0.88);

  // Several black plumes break up the skyline. Root the emitters in the
  // charred wood rather than placing free-floating smoke over the valley.
  for (const [along, offset] of [
    [240, -162], [890, 398], [1400, -580], [1680, 128],
    [2400, 920], [2820, -1240], [3270, -185], [4020, 410],
  ]) {
    const pz = z + along;
    log(routeX(pz) + offset, pz, 1.23, 0.54, true);
  }

  // Basalt outcrops cast shade beside the trail as the forest thins.
  for (const [pz, side] of [[-1120, 1], [-130, -1], [780, 1], [1610, -1], [2690, -1], [3150, 1], [3540, -1]]) {
    const px = routeX(pz) + side * 172;
    for (const [dx, dz, size] of [[0, 0, 4.6], [86, 73, 3.5], [-28, -99, 2.25], [-47, 103, 1.42]]) {
      place("basalt", px + side * dx, pz + dz, size, random() * TAU, true);
    }
  }

  const { minX, maxX, minZ, maxZ } = terrain.playableBounds;
  for (let i = minX - 500; i < maxX + 500; i += 79) {
    for (let j = minZ - 500; j < maxZ + 500; j += 79) {
      const px = i + random() * 53, pz = j + random() * 53;
      if (Math.abs(px - x) < 305 && Math.abs(pz - z) < 275) continue;
      const forest = forestDensity(px, pz);
      const roll = random();
      if (roll < 0.04 + forest * 0.66) {
        const size = 0.61 + 0.83 * random();
        const type = random();
        if (type < 0.09) log(px, pz, size, random() * TAU);
        else place(type < 0.24 ? "stump" : type < 0.47 ? "fork" : "snag", px, pz, size);
      } else if (roll > 0.81) {
        const size = 0.32 + 1.65 * random() ** 2;
        place("basalt", px, pz, size);
      }
    }
  }
  renderScatteredProps(context.scene, context.shadows, props, shapes, burntModel, "snag");
  scatterGravel(context, terrain);
  return smoke;
}
