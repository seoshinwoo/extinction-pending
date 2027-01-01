import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom, mix, smoothstep } from "../../MapLayout";
import { Batch, type SceneryProp } from "../../Scenery";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { ENTRANCE, flowerCover, lupineShare, START, trailX } from "./Layout";

type Point = [number, number, number];
type Detail = "close" | "middle" | "distant";
const TAU = 2 * Math.PI;
const GOLDEN_ANGLE = 2.39996;
const FOLIAGE = [0x87b232, 0xc3ce3f, 0x658827, 0x9ec138, 0x638026];

// Tangential offsets give the two halves of a folded blade or petal.
function radial(angle: number, r: number, y: number, offset = 0): Point {
  const x = Math.cos(angle);
  const z = Math.sin(angle);
  return [x * r - z * offset, y, z * r + x * offset];
}

function leaves(m: Facets, detail: Detail): void {
  const count = detail === "close" ? 13 : 7;
  for (let i = 0; i < count; i++) {
    const angle = GOLDEN_ANGLE * i;
    const color = FOLIAGE[i % FOLIAGE.length];
    const reach = 2.7 + ((i * 0.7) % 2.8);
    const height = 9.3 - reach + Math.cos(i * 1.3);
    const tip = radial(angle, reach, height);
    const root = radial(angle, -0.1, -0.7);
    if (detail === "close" && i < 7) {
      const ridge = radial(angle, reach * 0.45, height * 0.86);
      for (const side of [-1, 1]) {
        const edge = radial(angle, reach * 0.45, height * 0.7, side * 0.91);
        m.triangle(root, ridge, edge, color, 0.86);
        m.triangle(ridge, tip, edge, color, 1 + side * 0.13);
      }
    } else {
      m.triangle(root, tip, radial(angle, 1.4, -0.6, 1.25), color);
    }
  }
}

function lupine(detail: Detail): Facets {
  const m = new Facets();
  if (detail === "distant") {
    m.loft(
      3,
      [
        [-0.3, 0.42, 0.42],
        [8, 3.4, 3.4],
        [15, 0, 0],
      ],
      0x9368ec,
    );
    return m;
  }
  leaves(m, detail);
  if (detail === "middle") {
    // Stagger the tiers so the silhouette stays scalloped at a distance.
    for (let i = 0; i < 3; i++) {
      const r = 2.8 - i * 0.61;
      const y = 6.4 + i * 3;
      m.loft(
        3,
        [
          [y - 3.7, 0.54, 0.54],
          [y, r, r],
          [y + 3.7, 0, 0],
        ],
        [0x5634b6, 0x774bd8, 0xa477f5][i],
        0.29,
        i * 1.07,
      );
    }
    return m;
  }
  m.loft(
    3,
    [
      [-0.6, 0.26, 0.26],
      [6, 0.18, 0.18],
    ],
    0x4a882c,
  );
  m.loft(
    4,
    [
      [4, 0.42, 0.42],
      [6, 1.65, 1.65],
      [15.6, 0, 0],
    ],
    0x5537b6,
  );
  // The open lower florets give way to small, pale buds at the tip.
  const colors = [0x4e2ca5, 0x6034c7, 0x7242db, 0x915cf3, 0xb388ff];
  for (let i = 0; i < 20; i++) {
    const angle = i * GOLDEN_ANGLE;
    const u = i / 19;
    const r = 2.31 - 1.78 * u * u;
    const y = 5.8 + 9 * u;
    const color = colors[Math.floor(i / 4)];
    const foot = radial(angle, r * 0.26, y - 1.65);
    const crest = radial(angle, r * 0.72, y + 1.34);
    const nose = radial(angle, r, y);
    for (const side of [-1, 1]) {
      const wing = radial(angle, r * 0.57, y + 0.22, side * (0.36 + 0.46 * r));
      m.triangle(foot, nose, wing, color, 0.81 + side * 0.08);
      m.triangle(nose, crest, wing, color, 1.03 + side * 0.08);
    }
  }
  return m;
}

function poppy(detail: Detail): Facets {
  const m = new Facets();
  if (detail === "distant") {
    m.loft(
      3,
      [
        [-0.3, 0.16, 0.16],
        [8, 3.7, 3.7],
      ],
      0xffdf24,
    );
    return m;
  }
  leaves(m, detail);
  m.loft(
    3,
    [
      [-0.6, 0.19, 0.19],
      [6.4, 0.13, 0.13],
    ],
    0x588626,
  );
  if (detail === "middle") {
    m.loft(
      3,
      [
        [6.12, 1.27, 1.27],
        [7.32, 0, 0],
      ],
      0xff9810,
    );
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      const tip = radial(a, 3, 8.4 + 0.5 * Math.cos(i * 2));
      for (const side of [-1, 1]) {
        m.triangle([0, 5.9, 0], tip, radial(a, 2.35, 7.85, side * 1.67), 0xffce11, 1 + side * 0.1);
      }
    }
    return m;
  }
  m.loft(
    6,
    [
      [5.73, 0.53, 0.53],
      [6.6, 0.98, 0.98],
      [7.14, 0.52, 0.52],
    ],
    0xff8c0d,
  );
  for (let i = 0; i < 7; i++) {
    const angle = (i * TAU) / 7;
    const y = 8 + 0.57 * Math.sin(i * 2.5);
    const foot = radial(angle, 0.45, 6);
    const ridge = radial(angle, 2.12, 6.82);
    const end = radial(angle, 2.89, y);
    for (const side of [-1, 1]) {
      const wing = radial(angle, 2.38, y - 0.38, 1.33 * side);
      m.triangle(foot, ridge, wing, 0xffbc06, 1 + side * 0.09);
      m.triangle(ridge, end, wing, 0xffea29, 1 + side * 0.07);
    }
  }
  return m;
}

// Sample the wind at the root of each plant. Bending increases quadratically
// up the stalk, keeping the stem anchored and all the petals together.
function windMaterial({ scene, sunlight }: MapContext): ShaderMaterial {
  const material = new ShaderMaterial(
    "prairie-wind",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position, normal;
      attribute vec4 color;
      attribute vec4 world0, world1, world2, world3;
      uniform mat4 viewProjection;
      uniform vec3 sun;
      uniform float time;
      varying vec3 tint;
      void main() {
        mat4 model = mat4(world0, world1, world2, world3);
        vec4 p = model * vec4(position, 1.);
        float h = max(0., p.y - world3.y);
        float gust = sin(dot(world3.xz, vec2(.048, .034)) - time * 2.35);
        float ripple = sin(dot(world3.xz, vec2(.147, -.102)) - time * 4.);
        p.xz += h*h * .008 * vec2(.58 + gust * .47 + ripple * .24, .21 * gust);
        vec3 n = normalize(mat3(model) * normal);
        float variety = fract(dot(world3.xz, vec2(.185, .421)));
        tint = color.rgb;
        if (color.b > color.g) {
          // A wash of cobalt and amethyst, with a few brighter lilac tops.
          float blue = .5 + .5 * sin(dot(world3.xz, vec2(.068, .049)));
          tint.r *= .96 + variety * .27 - .57 * blue;
          tint.g += .07 * blue;
          tint *= .95;
        }
        tint *= .77 + .34 * abs(dot(n, sun));
        tint *= mix(.46, 1.09, smoothstep(-1., 7., position.y));
        gl_Position = viewProjection * p;
      }
    `,
      fragmentSource: `
      precision mediump float;
      varying vec3 tint;
      void main() {
        gl_FragColor = vec4(tint, 1.);
      }
    `,
    },
    {
      attributes: ["position", "normal", "color"],
      uniforms: ["viewProjection", "time", "sun"],
    },
  );
  material.backFaceCulling = false;
  material.setVector3("sun", sunlight.direction.normalizeToNew());
  return material;
}

const TILE = 96;
const ROWS = 18;
const REACH = 1140;
const FAR_TILE = TILE * 3;
const HORIZON = 3100;
type Plant = SceneryProp<"lupine" | "poppy"> & { variation: number };

function sow(terrain: Terrain, tx: number, tz: number, tile = TILE): Plant[] {
  const random = createRandom(Math.imul(tx, 73856093) ^ Math.imul(tz, 19349663));
  const plants: Plant[] = [];
  for (let i = 0; i < ROWS * ROWS; i++) {
    const x = tile * (tx + ((i % ROWS) + random()) / ROWS);
    const z = tile * (tz + (Math.floor(i / ROWS) + random()) / ROWS);
    const cover = flowerCover(x, z);
    if (random() >= cover) continue;
    const size = (0.77 + 0.48 * random()) * (0.58 + cover * 0.42);
    const width = size * (0.92 + 0.36 * random()) * (tile === TILE ? 1 : 2.3);
    const yaw = random() * TAU;
    const lupine = random() < lupineShare(x, z);
    plants.push({
      x,
      z,
      y: terrain.getHeightAt(x, z) - 0.12,
      yaw,
      width,
      depth: width,
      height: size * (lupine ? 0.91 : 1.16),
      kind: lupine ? "lupine" : "poppy",
      variation: random(),
    });
  }
  return plants;
}

// Washouts leave fragments of red sandstone and tufts on the two banks.
function trailBanks(context: MapContext, terrain: Terrain, material: StandardMaterial) {
  const random = createRandom(2713);
  const banks = new Facets();
  for (const side of [-1, 1]) {
    for (let z = START.z - 240; z < ENTRANCE; z += 4 + random() * 6) {
      let edge = trailX(z);
      while (Math.abs(edge - START.x) < 440 && flowerCover(edge, z) < 0.28) edge += 3 * side;
      const x = edge - side * (random() * 13 + 5);
      const y = terrain.getHeightAt(x, z);
      const r = 0.67 + 3.8 * random() ** 2;
      banks.crown(x, y, z, r, r * 0.63, random() < 0.42 ? 0xa06641 : 0xd79e60, true);
      for (let k = 0; k < 9; k++) {
        const a = 2.4 * k;
        const u = edge + random() * 6 - 3,
          v = z + random() * 5;
        const h = terrain.getHeightAt(u, v);
        const dx = Math.cos(a),
          dz = Math.sin(a);
        banks.triangle(
          [u - dz, h - 0.8, v + dx],
          [u + dz, h - 0.8, v - dx],
          [u + dx * 5, h + 3 + random() * 4, v + dz * 5],
          FOLIAGE[k % FOLIAGE.length],
        );
      }
    }
  }
  banks.mesh("gully-banks", context.scene).material = material;
}

export function createFlowers(context: MapContext, terrain: Terrain): void {
  const { scene, camera } = context;
  const wind = windMaterial(context);
  const still = new StandardMaterial("distant-prairie", scene);
  still.specularColor.setAll(0);
  still.twoSidedLighting = true;
  still.backFaceCulling = false;
  trailBanks(context, terrain, still);
  function field(detail: Detail) {
    function batch(kind: "lupine" | "poppy", model: Facets) {
      const mesh = model.mesh(`${detail}-${kind}`, scene);
      const group = new Batch(mesh, still);
      if (detail !== "distant") mesh.material = wind;
      mesh.receiveShadows = false;
      return group;
    }
    return { lupine: batch("lupine", lupine(detail)), poppy: batch("poppy", poppy(detail)) };
  }
  const close = field("close");
  const middle = field("middle");
  const distant = field("distant");
  const tiles = new Map<number, Plant[]>();
  const drifts = new Map<number, Plant[]>();
  const lastEye = new Vector3(Infinity, 0, 0);
  const lastTarget = new Vector3(Infinity, 0, 0);
  let lastAspect = 0;
  let seconds = 0;
  scene.onBeforeRenderObservable.add(() => {
    const engine = scene.getEngine();
    seconds += Math.min(engine.getDeltaTime(), 100) / 1000;
    wind.setFloat("time", seconds);
    const target = camera.getTarget();
    const eye = camera.position;
    const aspect = engine.getAspectRatio(camera);
    if (
      aspect === lastAspect &&
      Vector3.DistanceSquared(lastEye, eye) < 4 &&
      Vector3.DistanceSquared(lastTarget, target) < 4
    )
      return;
    lastAspect = aspect;
    lastEye.copyFrom(eye);
    lastTarget.copyFrom(target);

    // The cache follows the eye, independent of direction. Turning back
    // reuses terrain samples, and revisiting a tile grows the same plants.
    const ray = target.subtract(eye);
    const groundLength2 = Math.max(0.01, ray.x * ray.x + ray.z * ray.z);
    const forward = ray.normalizeToNew();
    // Keep the meadow centered near the player even at maximum camera zoom.
    const focus = eye.add(forward.scale(Math.max(0, ray.length() - 220)));
    const cone = 1 / Math.hypot(1, Math.tan(camera.fov / 2) * Math.hypot(aspect, 1));
    const nearby = new Set<number>();
    for (let tx = Math.floor((focus.x - REACH) / TILE); tx <= (focus.x + REACH) / TILE; tx++) {
      for (let tz = Math.floor((focus.z - REACH) / TILE); tz <= (focus.z + REACH) / TILE; tz++) {
        const key = tx * 1024 + tz;
        nearby.add(key);
        const cx = (tx + 0.5) * TILE - eye.x;
        const cz = (tz + 0.5) * TILE - eye.z;
        if (Math.hypot(cx + eye.x - focus.x, cz + eye.z - focus.z) > REACH + TILE) continue;
        const distance = Math.hypot(cx, cz);
        if (cx * forward.x + cz * forward.z < distance * cone - TILE - Math.abs(forward.y) * 240) continue;
        let plants = tiles.get(key);
        if (!plants) tiles.set(key, (plants = sow(terrain, tx, tz)));
        for (const p of plants) {
          const dx = p.x - eye.x;
          const dz = p.z - eye.z;
          const dy = p.y + 7 - eye.y;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dx * forward.x + dy * forward.y + dz * forward.z < d * cone - 22) continue;
          const range = d - p.variation * 47;
          if (range >= 350 && p.variation <= 0.42 + 0.36 * smoothstep(420, 810, d)) continue;
          const radius2 = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
          if (radius2 > REACH * REACH) continue;
          let size = 1 - smoothstep(810, REACH, Math.sqrt(radius2));
          // Part the flowers in the sightline, even when the camera skims
          // a hillside just behind the dinosaur.
          const t = Math.min(1, (dx * ray.x + dz * ray.z) / groundLength2);
          if (t > 0) {
            const gap2 = (dx - t * ray.x) ** 2 + (dz - t * ray.z) ** 2;
            if (gap2 < 20 * 20) {
              const clearance = eye.y + t * (ray.y - 6) - p.y;
              const height = (p.kind === "lupine" ? 16 : 9) * p.height;
              const room = Math.min(1, Math.max(0.12, clearance / height));
              size *= mix(room, 1, smoothstep(5, 20, Math.sqrt(gap2)));
            }
          }
          const group = range < 180 ? close : range < 350 ? middle : distant;
          group[p.kind].add(p, size);
        }
      }
    }
    for (const key of tiles.keys()) if (!nearby.has(key)) tiles.delete(key);
    // Continue past the first hills on a much coarser lattice, sharing the
    // distant batches. Each speck now represents a clump of adjacent flowers.
    nearby.clear();
    if (eye.y > -80) {
      for (let tx = Math.floor((focus.x - HORIZON) / FAR_TILE); tx <= (focus.x + HORIZON) / FAR_TILE; tx++) {
        for (let tz = Math.floor((focus.z - HORIZON) / FAR_TILE); tz <= (focus.z + HORIZON) / FAR_TILE; tz++) {
          const cx = (tx + 0.5) * FAR_TILE - focus.x;
          const cz = (tz + 0.5) * FAR_TILE - focus.z;
          const distance = Math.hypot(cx, cz);
          if (distance > HORIZON + FAR_TILE || distance < 630) continue;
          const key = tx * 1024 + tz;
          nearby.add(key);
          if (cx * forward.x + cz * forward.z < distance * cone - FAR_TILE) continue;
          let patch = drifts.get(key);
          if (!patch) drifts.set(key, (patch = sow(terrain, tx, tz, FAR_TILE)));
          for (const p of patch) {
            const d = Math.sqrt((p.x - focus.x) ** 2 + (p.z - focus.z) ** 2);
            if (d < 770 || d > HORIZON) continue;
            const size = smoothstep(770, 1080, d) * (1 - smoothstep(2300, HORIZON, d));
            distant[p.kind].add(p, size);
          }
        }
      }
    }
    for (const key of drifts.keys()) if (!nearby.has(key)) drifts.delete(key);
    for (const group of [close, middle, distant]) {
      group.lupine.upload();
      group.poppy.upload();
    }
  });
}
