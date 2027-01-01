import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import type { MapContext } from "../../MapDefinition";
import { createRandom, mix, smoothstep } from "../../MapLayout";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { CENTER, ENTRANCE, islandRadius, rampX, rimRadius, shoreRadius, WATER } from "./Layout";

type Point = [number, number, number];
const TAU = 2 * Math.PI;
function point(a: number, r: number, y: number): Point {
  return [CENTER.x + r * Math.cos(a), y, CENTER.z + r * Math.sin(a)];
}

// Below the exposed upper cliff the strata turn in toward the light well.
// The lowermost bands pull back into the wall, leaving a sheltered beach.
function vault(rock: Facets) {
  const random = createRandom(8604);
  const shades = [0x917f82, 0x9c8d81, 0xaea39b, 0x827880, 0x5c6079, 0x444d69, 0x383f56, 0x324963, 0x3a5571, 0x243952];
  function section(a: number): Point[] {
    const rim = rimRadius(a);
    const south = smoothstep(0.915, 0.967, -Math.sin(a));
    const spout = 1 - smoothstep(0.08, 0.19, Math.abs(a - 2.2));
    const r = mix(457 + 44 * Math.sin(6 * a) + 36 * Math.cos(9 * a) + random() * 30, 470, spout);
    const y = mix(14 + random() * 27, 26, spout);
    const arch = smoothstep(0.956, 1, -Math.sin(a));
    const back = mix(rim + 10, 717 - arch * 40, south);
    const foot = mix(rim - 195, 690, south);
    const ceiling = mix(-230 - random() * 40, -105 + 65 * arch, south);
    const crest = 55 + south * (22 * Math.sin(21 * a) - 31 * arch);
    return [
      point(a, back, crest),
      point(a, mix(rim - 88, 634, south), 48 + 11 * Math.sin(14 * a) - 25 * arch),
      point(a, r + 70, y + random() * 8),
      point(a, r, y),
      point(a, r + 4, -9 - random() * 12),
      point(a, r + 28 + random() * 23, -33 - random() * 13),
      point(a, mix(r + 50, foot, 0.42), -51 - random() * 20),
      point(a, foot, ceiling * 0.83),
      point(a, foot - random() * 8, ceiling),
      point(a, mix(rim - 172, back + 12, south), mix(-327, ceiling + 17, south)),
      point(a, back, mix(-342, crest, south)),
    ];
  }
  const segments = 105;
  const first = section(0);
  let previous = first;
  for (let i = 1; i <= segments; i++) {
    const a = (i * TAU) / segments;
    const current = i === segments ? first : section(a);
    for (const [j, shade] of shades.entries()) {
      const light = 0.88 + random() * 0.22;
      const tint = j === 9 && current[j + 1][1] > -150 ? 0x927e82 : shade;
      rock.triangle(previous[j], previous[j + 1], current[j], tint, light);
      rock.triangle(current[j], previous[j + 1], current[j + 1], tint, light * 0.94);
    }
    previous = current;
    if (-Math.sin(a) > 0.936) {
      const [u, top, v] = current[0];
      const base = current[9][1];
      rock.crown(u, (base + top) * 0.5, v - 3, 43, (top - base) * 0.61, i % 2 ? 0xa59494 : 0x927d7d);
      rock.crown(u, top - 8, v - 12, 44, 23, 0xcab094);
      rock.crown(u, top + 9, v - 12, 38, 10, 0x95b640, true);
      for (let j = 0; j < 4; j++) {
        const ax = u + random() * 38 - 19,
          az = v - 39 - random() * 10;
        rock.loft(
          5,
          [
            [top - 16 - random() * 69, 0.5, 0.5, ax, az - 5],
            [top - 10, 5, 4, ax, az],
            [top + 11, 6, 4, ax, az + 10],
          ],
          j % 2 ? 0x5b8126 : 0x7dae43,
        );
      }
    }
    if (Math.abs(a - 2.2) < 0.1) continue;
    const [x, y, z] = current[3];
    // Broken lips, hanging gardens and clustered stalactites.
    const reach = 26 + random() * 26;
    rock.crown(x + 19 * Math.cos(a), y - 23, z + 19 * Math.sin(a), reach, 24, 0x928695);
    if (i % 3) {
      rock.crown(x + 9 * Math.cos(a), y, z + 9 * Math.sin(a), reach * 0.85, 8, 0x76a342, true);
      for (let j = 0; j < 4; j++) {
        const u = x - Math.cos(a) * 18 + random() * 24 - 12;
        const v = z - Math.sin(a) * 18 + random() * 24 - 12;
        const l = 19 + random() ** 2 * 74;
        rock.loft(
          4,
          [
            [y - l, 0.5, 0.5, u, v],
            [y - l * 0.45, 4, 3, u + 1, v],
            [y + 3, 5, 6, u, v],
          ],
          j % 2 ? 0x519739 : 0x88c443,
        );
      }
    }
    for (let j = 0; j < 3; j++) {
      const [u, , v] = current[j % 2 ? 5 : 6];
      const px = u + 30 * random() - 15,
        pz = v + 30 * random() - 15;
      const h = 67 + random() ** 2 * 100;
      const b = 6 + h * 0.096;
      rock.loft(
        6,
        [
          [-h, 0.35, 0.32, px + 3, pz],
          [-h * 0.62, b * 0.45, b * 0.6, px, pz],
          [-28, b, b * 0.92, px - 1, pz],
          [-5, b * 1.3, b * 1.2, px, pz],
        ],
        i % 4 ? 0x6d7890 : 0x858898,
        0.4,
      );
    }
  }
}

function palms(foliage: Facets, x: number, y: number, z: number, size: number, lean: number) {
  const h = y + size;
  const tx = x + lean * size * 0.26;
  const tz = z + size * 0.11;
  foliage.loft(
    7,
    [
      [y - 6, 7, 7, x, z],
      [y + size * 0.6, 4, 4, tx, tz - 2],
      [h, 3, 3, tx, tz],
    ],
    0x975332,
  );
  for (let i = 0; i < 15; i++) {
    const a = 2.4 * i;
    const r = size * (0.66 - 0.026 * i);
    const up = size * (0.036 + i * 0.024);
    const c = Math.cos(a),
      s = Math.sin(a);
    const color = [0x99cf24, 0x279552, 0x7eba19, 0xe2d825, 0x4b992d][i % 5];
    const base: Point = [tx, h, tz];
    const mid: Point = [tx + c * r * 0.6, h + up, tz + s * r * 0.6];
    const tip: Point = [tx + c * r, h + up * 1.1 - r * 0.59, tz + s * r];
    for (const side of [1, -1]) {
      const edge: Point = [mid[0] - s * side * r * 0.21, mid[1] - r * 0.18, mid[2] + c * side * r * 0.21];
      foliage.triangle(base, mid, edge, color, 0.94 + side * 0.14);
      foliage.triangle(edge, mid, tip, color, 0.8 + side * 0.12);
    }
  }
}

function banks(rock: Facets, plants: Facets, terrain: Terrain) {
  const random = createRandom(558);
  function boulder(x: number, z: number, r: number, h: number, color: number, moss: boolean) {
    const y = terrain.getHeightAt(x, z);
    rock.crown(x, y, z, r, h, color);
    if (moss) plants.crown(x, y + h * 0.8, z, r * 0.74, h * 0.29, random() < 0.4 ? 0x4e9d4e : 0x90bd33, true);
    if (h > 9) terrain.addCollisionObstacle({ x, z, radius: 0.79 * r, minY: y - h, maxY: y + h });
  }

  for (let i = 0; i < 166; i++) {
    const a = (i * TAU) / 166;
    const [x, , z] = point(a, rimRadius(a) + 8, 0);
    if (z < CENTER.z && Math.abs(x - CENTER.x) < 200) continue;
    const y = terrain.getHeightAt(x, z);
    const r = 24 + 15 * random();
    rock.crown(x, y - 7, z, r, r * 0.98, i % 3 ? 0xb8a18a : 0xd1b897);
    terrain.addCollisionObstacle({ x, z, radius: 23, minY: y - 75, maxY: y + 20 });
    if (i % 5 < 3) {
      const [u, , v] = point(a, rimRadius(a) - 9, 0);
      plants.crown(u, y + 8, v, r * 0.85, 11, 0x97b73a, true);
    }
  }

  // A paired chain of irregular stones carries the path right to the water.
  for (const side of [-1, 1]) {
    for (let z = ENTRANCE; z < CENTER.z - 526; z += 28) {
      const x = rampX(z) + side * (107 + random() * 10);
      boulder(x, z, 20 + random() * 12, 10 + random() * 16, z < 1210 ? 0xc39c7a : 0x8092a3, random() < 0.35);
      boulder(x - side * 25, z, 4 + random() * 9, 3 + random() * 5, 0xad9c8a, false);
      if (z > ENTRANCE + 235) {
        const wall = x + side * 74;
        const y = terrain.getHeightAt(wall, z);
        rock.crown(wall, y - 24, z, 49, 54, 0x736f7f);
      }
    }
  }

  for (let i = 0; i < 280; i++) {
    const a = random() * TAU;
    const island = i < 104;
    const d = island ? islandRadius(a) - random() * 68 : shoreRadius(a) + random() * 210;
    const [x, , z] = point(a, d, 0);
    if (Math.abs(x - CENTER.x) < (island ? 36 : 103) && z < CENTER.z) continue;
    const r = island ? 8 + random() * 24 : 7 + random() ** 2 * 39;
    const h = r * (0.46 + random() * 0.83);
    boulder(x, z, r, h, island ? 0xb4a592 : 0x64748d, random() < (island ? 0.68 : 0.27));
  }
  for (const [dx, dz, h, lean] of [
    [-45, 5, 84, -0.86],
    [27, 37, 116, 0.54],
    [52, -26, 66, 0.85],
    [-63, -24, 49, -1],
    [9, -3, 39, 0.26],
    [-314, 487, 57, -0.86],
    [491, 304, 66, 0.74],
    [-505, -192, 58, -0.6],
  ]) {
    const x = CENTER.x + dx,
      z = CENTER.z + dz;
    const y = terrain.getHeightAt(x, z);
    palms(plants, x, y, z, h, lean);
    terrain.addCollisionObstacle({ x, z, radius: 6, minY: y - 5, maxY: y + h * 0.68 });
  }
  for (let i = 0; i < 400; i++) {
    const a = random() * TAU;
    const d = i < 190 ? 116 * Math.sqrt(random()) : shoreRadius(a) + random() * 167;
    const [x, , z] = point(a, d, 0);
    const y = terrain.getHeightAt(x, z);
    if (y < WATER || (z < CENTER.z - 420 && Math.abs(x - CENTER.x) < 70)) continue;
    for (let k = 0; k < 8; k++) {
      const t = a + k * 2.4;
      const u = 3 + random() * 10;
      const c = u * Math.cos(t),
        s = u * Math.sin(t);
      plants.triangle(
        [x - s * 0.24, y - 2, z + c * 0.24],
        [x + s * 0.24, y - 2, z - c * 0.24],
        [x + c, y + 14 - k, z + s],
        [0x1a906e, 0x82b637, 0x41a345, 0xb0d539][k % 4],
      );
    }
  }
}

// The opening in the ceiling casts a fan of dusty light onto the southeast
// shallows. Fade it out at close range to keep the island walkable on camera.
function lightWell({ scene }: MapContext) {
  const mesh = MeshBuilder.CreatePlane("sunbeams", { size: 2 }, scene);
  mesh.position.set(CENTER.x + 100, WATER, CENTER.z - 110);
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;
  const material = new ShaderMaterial(
    "cave-light",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      uniform mat4 world, view, projection;
      varying vec2 uv;
      void main() {
        uv = vec2(position.x, .5+.5*position.y);
        vec4 p = view*world*vec4(vec3(216.,511.,105.)*uv.y,1.);
        p.x += uv.x*mix(235.,86.,uv.y);
        gl_Position = projection*p;
      }`,
      fragmentSource: `
      precision highp float;
      varying vec2 uv;
      void main() {
        float x = uv.x;
        float rays = .52 + .16*cos(x*20.) + .12*sin(47.*x) + .09*sin(73.*x);
        float amount = (1.-smoothstep(.36,1.,abs(x)))*smoothstep(0.,.84,uv.y);
        float fade = smoothstep(72.,310.,1./gl_FragCoord.w)*(1.-smoothstep(1100.,1700.,1./gl_FragCoord.w));
        gl_FragColor = vec4(1.,.9,.52,rays*amount*fade*.86);
      }`,
    },
    { attributes: ["position"], uniforms: ["world", "view", "projection"], needAlphaBlending: true },
  );
  material.backFaceCulling = false;
  material.disableDepthWrite = true;
  mesh.material = material;
}

export function createCavern(context: MapContext, terrain: Terrain) {
  const { scene, camera, shadows } = context;
  const roof = new Facets(),
    rocks = new Facets(),
    garden = new Facets();
  vault(roof);
  banks(rocks, garden, terrain);
  const stone = new StandardMaterial("limestone", scene);
  stone.specularColor.setAll(0.02);
  stone.backFaceCulling = false;
  stone.twoSidedLighting = true;
  const walls = rocks.mesh("cenote", scene);
  walls.material = stone;
  const plants = garden.mesh("oasis", scene);
  const foliage = stone.clone("sunlit-palm-fronds");
  foliage.emissiveColor.set(0.25, 0.23, 0.044);
  plants.material = foliage;
  shadows.addShadowCaster(walls);
  shadows.addShadowCaster(plants);
  const ceiling = stone.clone("overhang");
  const cut = new Plane(0, 1, 0, -10000);
  ceiling.clipPlane = cut;
  roof.mesh("vault", scene).material = ceiling;
  const sight = new Plane(0, 1, 0, -10000);
  stone.clipPlane = sight;
  foliage.clipPlane = sight;
  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget();
    const blocked = target.y < -175 && camera.position.y > -140;
    cut.d = blocked ? -target.y - 90 : -10000;
    // Cut away foreground shrubs when the orbit passes behind a palm.
    camera.position.subtractToRef(target, sight.normal);
    sight.normal.normalize();
    const island = Math.hypot(target.x - CENTER.x, target.z - CENTER.z) < 195;
    sight.d = -sight.normal.dot(target) - (island ? 9 : camera.radius);
  });
  lightWell(context);
}
