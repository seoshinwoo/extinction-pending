import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { TEMPLE } from "./JungleLayout";

type Point = [number, number, number];
export const TEMPLE_WALL = 204;
const ROOF = [
  [102, TEMPLE_WALL, 19], [121, 173, 22], [143, 146, 22], [165, 119, 22],
  [187, 92, 21], [208, 63, 46], [254, 52, 12], [266, 33, 12],
];
const STONE = [0x869481, 0x788b7f, 0x809182, 0x93a18b, 0x758981];
const SLATE = 0x344c4b, TRIM = 0xb5b694, GOLD = 0xffbb48, JADE = 0x31dac3;
const MOSS = [0x5f963f, 0x84b833, 0x388042, 0x397243];
const SIDES = [-1, 1];

// Model in temple-local coordinates, batching the masonry, carvings and vines
// together. Only the floor is separate, so a wall cutaway never cuts the floor.
class Masonry extends Facets {
  readonly rng = createRandom(4091);
  readonly solids: { x: number; z: number; radius: number; height: number }[] = [];

  block(x: number, y: number, z: number, w: number, h: number, d: number, color: number): void {
    const rx = w * Math.SQRT1_2, rz = d * Math.SQRT1_2;
    this.loft(4, [[y, rx, rz, x, z], [y + h, rx, rz, x, z]], color, 0, Math.PI / 4);
  }

  moss(x: number, y: number, z: number, r: number): void {
    const color = MOSS[Math.floor(this.rng() * MOSS.length)];
    this.loft(6, [[y - 1, r, r, x, z], [y + 0.28 * r, r * 0.75, r * 0.68, x, z]], color, 0.58);
  }

  // The drooping stems meander behind pairs of folded, pointed leaves.
  ivy(x: number, y: number, z: number, length: number): void {
    this.moss(x, y, z, 7 + 7 * this.rng());
    for (let i = 0; i < length; i += 7) {
      const u = x + 3 * Math.sin(i / 13);
      const v = z + 2 * Math.sin(i / 9);
      const top = y - i;
      this.loft(3, [[top - 7, 1, 1, x + 3 * Math.sin((i + 7) / 13), z + 2 * Math.sin((i + 7) / 9)],
        [top, 1, 1, u, v]], 0x427133);
      for (const s of SIDES) {
        const tip: Point = [u + s * (3 + this.rng() * 5), top - 9, v + s * 5];
        const root: Point = [u, top, v];
        const color = MOSS[Math.floor(this.rng() * MOSS.length)];
        this.triangle(root, [u + s * 6, top - 2, v], tip, color, 1.25);
        this.triangle(tip, [u + s, top - 2, v + s * 5], root, color, 0.89);
      }
    }
  }

  fern(x: number, y: number, z: number, r: number): void {
    this.moss(x, y, z, r);
    for (let i = 0; i < 12; i++) {
      const angle = i * 2.4;
      const c = r * Math.cos(angle), s = r * Math.sin(angle);
      const root: Point = [x, y, z];
      const ridge: Point = [x + c, y + r * (0.7 + this.rng()), z + s];
      const tip: Point = [x + c * 1.8, ridge[1] - r * 0.5, z + s * 1.8];
      for (const side of SIDES) {
        const edge: Point = [ridge[0] - s * side * 0.32, ridge[1] - r * 0.3, ridge[2] + c * side * 0.32];
        this.triangle(root, edge, ridge, 0x279358);
        this.triangle(ridge, edge, tip, 0x7db838);
      }
    }
  }

  // Running bond with narrow, recessed dark joints and a worn plinth.
  wall(x: number, z: number, length: number, alongZ: boolean): void {
    const slab = (u: number, y: number, w: number, h: number, depth: number, color: number) => {
      if (alongZ) this.block(x, y, z + u, depth, h, w, color);
      else this.block(x + u, y, z, w, h, depth, color);
    };
    slab(0, -2, length, 104, 32, SLATE);
    for (let row = 0; row < 6; row++) {
      let u = -length / 2;
      while (u < length / 2) {
        const left = length / 2 - u;
        const w = left < 47 ? left : 24 + 12 * this.rng();
        const color = STONE[Math.floor(this.rng() * STONE.length)];
        slab(u + w / 2, row * 17, w - 0.6, 16.4, 35 + 2 * this.rng(), color);
        u += w;
      }
    }
    slab(0, -2, length, 10, 42, SLATE);
    slab(0, 8, length, 4, 40, TRIM);
    slab(0, 90, length, 6, 40, TRIM);
  }

  // One spine through the full thickness at each corner. A player placed
  // here by the minimap slides out instead of getting stuck between layers.
  wallColliders(sx: number, sz: number): void {
    const add = (x: number, z: number, radius: number) =>
      this.solids.push({ x: sx * x, z: sz * z, radius, height: 102 });
    for (let z = sz > 0 ? 0 : 8; z <= 144; z += 8) add(186, z, 20);
    for (let x = 70; x <= 144; x += 6) add(x, 186, 20);
    for (let u = 162; u <= 228; u += 6) {
      add(u, 228, 62);
      if (u < 228) add(228, u, 62);
    }
    for (let u = 115; u <= 278; u += 12.5) {
      add(u, 277, 14);
      add(277, u, 14);
    }
    for (let u = 241; u < 277; u += 12) {
      add(115, u, 14);
      add(u, 115, 14);
    }
  }

  column(x: number, z: number): void {
    this.solids.push({ x, z, radius: 22, height: 102 });
    this.block(x, 0, z, 32, 102, 32, SLATE);
    for (let i = 0; i < 5; i++) this.block(x, i * 20, z, 35, 19, 35, STONE[i]);
    for (const y of [0, 86]) {
      this.block(x, y, z, 46, 16, 46, SLATE);
      this.block(x, y + 4, z, 48, 4, 48, TRIM);
      this.block(x, y + 9, z, 47, 3, 47, GOLD);
    }
    for (const side of SIDES) {
      this.block(x, 20, z + 18 * side, 13, 60, 4, SLATE);
      this.block(x, 23, z + 20 * side, 3, 54, 2, GOLD);
      for (const y of [37, 63]) {
        this.block(x, y - 9, z + side * 21, 18, 18, 3, GOLD);
        this.block(x, y - 7, z + side * 23, 14, 14, 2, SLATE);
        this.block(x, y - 4, z + side * 24, 7, 8, 2, JADE);
      }
    }
    const side = Math.sign(x);
    this.ivy(x - side * 19, 99, z - 24, 26 + this.rng() * 63);
    this.ivy(x - side * 23, 99, z - 13, 19 + this.rng() * 44);
    this.fern(x + side * 17, 0, z + 18, 11);
    for (let i = 0; i < 6; i++) {
      this.moss(x - side * (21 + this.rng() * 14), 0, z + 53 * this.rng() - 26, 5 + this.rng() * 9);
    }
  }

  // A pair of stone guardians: the entire portal reads as an open jaw.
  gateway(side: number): void {
    const relief = (x: number, y: number, w: number, h: number, depth: number, color: number) =>
      this.block(x, y, side * (194 + depth / 2), w, h, depth, color);
    this.block(0, 92, side * 202, 190, 27, 56, SLATE);
    this.block(0, 96, side * 202, 164, 7, 68, GOLD);
    relief(0, 109, 150, 34, 39, STONE[1]);
    relief(0, 141, 164, 10, 44, TRIM);
    relief(0, 150, 119, 8, 41, SLATE);
    for (const sign of SIDES) {
      this.column(77 * sign, side * 202);
      relief(40 * sign, 113, 49, 23, 42, SLATE);
      relief(40 * sign, 116, 32, 15, 45, JADE);
      relief(40 * sign, 116, 6, 15, 47, SLATE);
      relief(54 * sign, 132, 46, 7, 47, GOLD);
      relief(30 * sign, 127, 23, 7, 48, GOLD);
      this.loft(4, [[71, 1, 1, 42 * sign, side * 220],
        [96, 10, 10, 46 * sign, side * 220]], 0xffe1a3);
      this.ivy(sign * 78, 150, side * 234, 41 + this.rng() * 36);
      this.ivy(sign * 65, 150, side * 237, 18 + this.rng() * 12);
    }
    relief(0, 103, 34, 15, 53, TRIM);
    relief(0, 116, 24, 28, 49, GOLD);
    relief(0, 121, 12, 16, 51, JADE);
  }

  // Receding terraces, each carrying a projecting, vine-covered cornice.
  roof(): void {
    for (const [y, r, h] of ROOF) {
      this.block(0, y, 0, r * 2, h - 10, r * 2, STONE[y % STONE.length]);
      this.block(0, y + h - 10, 0, r * 2 + 6, 5, r * 2 + 6, SLATE);
      this.block(0, y + h - 5, 0, r * 2 + 14, 5, r * 2 + 14, r < 70 ? GOLD : TRIM);
      for (const side of SIDES) {
        for (let i = 0; i < r / 10; i++) {
          const u = r * (this.rng() * 2 - 1);
          const v = (r + 7) * side;
          if (i % 2) this.ivy(v, y + h, u, 11 + this.rng() ** 3 * 59);
          else if (Math.abs(u) > 34) this.ivy(u, y + h, v, 14 + this.rng() ** 3 * 50);
        }
        if (r > 70) this.fern(side * r * 0.87, y + h, -r, 13);
      }
    }
    for (const side of SIDES) {
      this.block(0, 208, side * 63, 96, 36, 4, SLATE);
      for (const x of [-38, -22, 0, 22, 38]) {
        const h = 32 - Math.abs(x) / 2;
        this.block(x, 226 - h / 2, side * 66, 9, h, 4, x === 0 ? JADE : GOLD);
      }
    }
    this.loft(6, [[278, 18, 18], [288, 13, 13], [300, 0, 0]], JADE);
  }
}

function buildSanctuary(m: Masonry): void {
  m.roof();
  for (const side of SIDES) {
    m.gateway(side);
    m.wall(side * 186, 0, 2 * TEMPLE_WALL, true);
    for (const sign of SIDES) {
      m.wall(sign * 112, side * 186, 112, false);
      // Each buttress wraps around a corner without entering the hall.
      for (let i = 0; i < 4; i++) {
        const h = 20 * (i + 1), r = 288 - i * 21;
        const w = r - 104, d = r - 200;
        const p = r - d / 2;
        m.block(sign * (104 + w / 2), h - 20, side * p, w, 16, d, SLATE);
        m.block(sign * p, h - 20, side * 152, d, 16, 96, SLATE);
        for (let j = 0; j < 5; j++) {
          const u = 104 + w * (j + 0.5) / 5;
          m.block(sign * u, h - 20, side * r, w / 5 - 1, 16, 2 + m.rng() * 2, STONE[j]);
          m.block(sign * r, h - 20, side * u, 2 + m.rng() * 2, 16, w / 5 - 1, STONE[j]);
        }
        m.block(sign * (104 + w / 2), h - 4, side * (p + 1), w + 4, 4, d + 2, TRIM);
        m.block(sign * p, h - 4, side * 151, d + 4, 4, 98, TRIM);
        for (let j = 0; j < 6; j++) {
          m.moss(sign * (116 + (w - 12) * m.rng()), h, side * (r - 6), 13);
          m.moss(sign * (r - 10), h, side * (113 + (w - 9) * m.rng()), 12);
        }
        m.fern(sign * (r - 13), h, side * (r - 14), 11 + 3 * m.rng());
        m.ivy(sign * 103, h, side * (r - 6), 11 + 9 * m.rng());
        if (i > 0) m.ivy(sign * (122 + (w - 44) * m.rng()), h, side * (r + 2), 17);
      }
      m.wallColliders(sign, side);
    }

    // The side shrines and colonnades leave an uninterrupted central aisle.
    m.block(0, 88, 114 * side, 160, 15, 31, SLATE);
    m.block(0, 92, 114 * side, 160, 4, 36, TRIM);
    m.block(0, 89, 114 * side, 160, 1, 34, GOLD);
    for (const z of [-114, 0, 114]) m.column(74 * side, z);
    const x = 144 * side;
    m.solids.push({ x, z: 0, radius: 29, height: 80 });
    for (let i = 0; i < 3; i++) {
      const r = 31 - i * 4;
      m.loft(8, [[i * 7, r, r, x], [i * 7 + 7, r, r, x]], [SLATE, GOLD, TRIM][i], 0);
    }
    m.loft(6, [[21, 6, 6, x], [47, 17, 17, x], [76, 0, 0, x]], JADE);
    for (let z = -151; z <= 151; z += 20) {
      m.ivy(side * 164, 103, z, 28 + m.rng() * 62);
      m.fern(side * 161, 0, z, 10 + m.rng() * 8);
      m.moss(side * (137 + 14 * m.rng()), 0, z, 7 + m.rng() * 10);
    }
  }
  // The pendant lights a sunburst set into the paving below.
  m.loft(12, [[92, 36, 36], [103, 42, 42]], GOLD);
  m.loft(8, [[60, 1, 1], [80, 19, 19], [94, 15, 15]], 0xffdf87);
}

function paving(): Facets {
  const m = new Masonry();
  for (let i = -7; i < 7; i++) {
    for (let j = -8; j < 8; j++) {
      const color = STONE[Math.floor(m.rng() * STONE.length)];
      m.block(i * 25 + 12.5, -1, j * 25 + 12.5, 24.45, 1.22, 24.45, color);
    }
  }
  for (const [r, y, color] of [[60, 0.28, SLATE], [57, 0.34, GOLD], [54, 0.4, SLATE], [19, 0.51, JADE]]) {
    m.loft(32, [[y - 1, r, r], [y, r, r]], color, 0);
  }
  for (let i = 0; i < 16; i++) {
    const point = (j: number, radius: number): Point =>
      [Math.sin(j * Math.PI / 8) * radius, 0.45, Math.cos(j * Math.PI / 8) * radius];
    m.triangle(point(i + 1, 27), point(i + 0.5, i % 2 ? 41 : 52), point(i, 27), GOLD);
    m.triangle(point(i + 1, 27), point(i, 27), [0, 0.45, 0], TRIM);
  }
  return m;
}

export function createTemple({ scene, shadows, camera }: MapContext, terrain: Terrain): void {
  const model = new Masonry();
  buildSanctuary(model);
  const temple = model.mesh("jungle-temple", scene);
  const floor = paving().mesh("temple-sun-mosaic", scene);
  const material = new StandardMaterial("temple-stone", scene);
  material.specularColor.setAll(0.055);
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  material.emissiveColor.set(0.09, 0.08, 0.06);
  floor.material = material.clone("temple-paving");
  temple.material = material;
  for (const part of [temple, floor]) {
    part.position.set(TEMPLE.x, TEMPLE.y, TEMPLE.z);
    part.freezeWorldMatrix();
  }
  shadows.addShadowCaster(temple);
  const light = new PointLight("temple-amber", temple.position.add(new Vector3(0, 63, 0)), scene);
  light.diffuse.set(1, 0.61, 0.26);
  light.intensity = 1.05;
  light.range = 205;
  light.includedOnlyMeshes = [temple, floor];

  const { solids } = model;
  for (const { x, z, radius, height } of solids) {
    terrain.addCollisionObstacle({ x: TEMPLE.x + x, z: TEMPLE.z + z, radius,
      minY: TEMPLE.y - 5, maxY: TEMPLE.y + height });
  }
  for (const [y, r, h] of ROOF) {
    terrain.addMeteorShelter({
      ...TEMPLE, yaw: 0, rectangular: true, roofHalfWidth: r, roofHalfDepth: r,
      safeHalfWidth: r, safeHalfDepth: r, roofHeight: TEMPLE.y + y + h,
    });
  }

  // Cut only occluding masonry, including pillars when orbiting in the hall.
  const cut = new Plane(0, 0, 1, 0);
  material.clipPlane = cut;
  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget();
    const dx = target.x - TEMPLE.x, dz = target.z - TEMPLE.z;
    const distance = Math.max(Math.abs(dx), Math.abs(dz));
    temple.setEnabled(distance < scene.fogEnd + 450);
    floor.setEnabled(distance < 1200);
    if (!temple.isEnabled()) return;
    const ray = camera.position.subtract(target);
    const horizontal = Math.max(0.01, ray.x ** 2 + ray.z ** 2);
    const occluded = distance < camera.radius + 325 && solids.some(({ x, z, radius, height }) => {
      const t = Math.min(1, ((x - dx) * ray.x + (z - dz) * ray.z) / horizontal);
      return t > 0 && t * ray.y < height &&
        (x - dx - t * ray.x) ** 2 + (z - dz - t * ray.z) ** 2 < (radius + 13) ** 2;
    });
    ray.normalizeToRef(cut.normal);
    const above = distance < TEMPLE_WALL + 16 && ray.y > 73;
    cut.d = -Vector3.Dot(cut.normal, target) - (occluded || above ? 15 : camera.radius);
  });
}
