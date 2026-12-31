import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { createRandom, smoothstep } from "../../MapLayout";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import type { Scene } from "@babylonjs/core/scene";
import { CAVES } from "./DesertLayout";

type Point = [number, number, number];
type Cave = typeof CAVES[number];
const HALF_DEPTH = 112;
const HALF_WIDTH = 63;

function sandstone(): Facets {
  const rock = new Facets();
  const random = createRandom(4713);
  // Paired outer and inner contours, from the left foot over the arch to the right.
  const profile = [
    [-146, -12, -63, -12], [-144, 12, -64, 10], [-122, 33, -61, 25],
    [-127, 44, -62, 34], [-111, 56, -58, 44], [-104, 82, -54, 55],
    [-107, 92, -46, 65], [-86, 109, -38, 72], [-76, 130, -27, 80],
    [-46, 137, -12, 83], [-13, 143, 5, 86], [23, 141, 23, 82],
    [59, 131, 34, 76], [91, 117, 48, 62], [107, 96, 55, 51],
    [101, 81, 58, 42], [115, 66, 62, 36], [130, 46, 61, 28],
    [122, 33, 64, 15], [148, 14, 63, 8], [156, -12, 63, -12],
  ];
  const strata = [0xc36939, 0xf8ae5c, 0xb75632, 0xe78442, 0xe99750, 0xb85431, 0xed8b46, 0xf5aa5a];
  const quad = (a: Point, b: Point, c: Point, d: Point, color: number, light: number) => {
    rock.triangle(a, b, c, color, light);
    rock.triangle(c, d, a, color, light * 0.96);
  };
  const sections = [-HALF_DEPTH, -87, -55, -12, 32, 73, HALF_DEPTH].map((z, index) => {
    const lip = index === 0 || index === 6;
    return profile.map(([x, y, u, h]) => {
      const outer: Point = [x * (0.91 + random() * 0.16), y + random() * 9, z + (random() - 0.5) * 19];
      const inner: Point = [u * (1 + random() * 0.04), h + random() * 5, z];
      if (lip) outer[2] *= 0.89;
      const bevel: Point = [
        0.75 * inner[0] + 0.25 * outer[0],
        0.75 * inner[1] + 0.25 * outer[1],
        inner[2] * (1.06 + random() * 0.06),
      ];
      return { outer, inner, bevel };
    });
  });
  for (let i = 1; i < profile.length; i++) {
    const layer = Math.min(i - 1, profile.length - 1 - i);
    const color = layer < strata.length ? strata[layer] : 0xffbf6b;
    for (let j = 1; j < sections.length; j++) {
      const a = sections[j - 1][i - 1], b = sections[j - 1][i];
      const c = sections[j][i], d = sections[j][i - 1];
      quad(a.outer, b.outer, c.outer, d.outer, color, 0.98 + random() * 0.09);
      quad(d.inner, c.inner, b.inner, a.inner, 0xcd7041, j === 1 || j === 6 ? 0.72 : 0.48);
    }
    for (const section of [sections[0], sections[sections.length - 1]]) {
      const a = section[i - 1], b = section[i];
      quad(a.outer, b.outer, b.bevel, a.bevel, color, 0.95 + random() * 0.12);
      quad(a.bevel, b.bevel, b.inner, a.inner, 0xcf6b38, 0.9);
    }
  }
  rock.loft(9, [[122, 76, 83], [143, 69, 81], [154, 49, 62, -9]], 0xed9146, 0.23);
  rock.loft(9, [[150, 54, 67, -9], [163, 42, 55, -14]], 0xffc56d, 0.19);
  // Eroded shoulders merge into the outcrop instead of ending at the tunnel wall.
  for (const side of [-1, 1]) {
    const x = side * 131;
    const z = side * 24;
    const h = side > 0 ? 122 : 66;
    rock.loft(8, [[-10, 72, 90, x, z], [27, 57, 73, x, z], [h * 0.63, 47, 52, x, z]],
      0xd4753b, 0.25);
    rock.loft(8, [[h * 0.52, 52, 62, x, z], [h * 0.7, 50, 54, x, z], [h, 32, 38, x - 7, z]],
      0xec9652, 0.18);
    rock.loft(8, [[h * 0.92, 39, 46, x - 7, z], [h, 40, 41, x - 7, z],
      [h + 12, 26, 28, x - 9, z]], 0xffb962, 0.17);
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) {
      const x = side * (86 + random() * 61);
      const z = (i % 2 ? -1 : 1) * (98 + random() * 30);
      const r = 7 + random() ** 2 * 23;
      rock.loft(6, [[-7, r, r, x, z], [r * 0.65, r, r * 0.8, x, z], [r, r * 0.7, r * 0.6, x, z]],
        strata[i % strata.length], 0.35);
    }
  }
  return rock;
}

function registerCave(terrain: Terrain, site: Cave, y: number): void {
  const cos = Math.cos(site.yaw), sin = Math.sin(site.yaw);
  for (const side of [-1, 1]) {
    terrain.addCollisionObstacle({
      x: site.x + side * (cos * 129 + sin * 24),
      z: site.z + side * (cos * 24 - sin * 129),
      radius: 64, minY: y - 10, maxY: y + 75,
    });
    for (let z = -90; z <= 90; z += 18) {
      const x = side * (HALF_WIDTH + 37);
      terrain.addCollisionObstacle({
        x: site.x + cos * x + sin * z,
        z: site.z - sin * x + cos * z,
        radius: 38, minY: y - 10, maxY: y + 70,
      });
    }
  }
  terrain.addMeteorShelter({
    ...site, rectangular: true,
    roofHalfWidth: 103, roofHalfDepth: HALF_DEPTH,
    safeHalfWidth: HALF_WIDTH, safeHalfDepth: HALF_DEPTH,
    roofHeight: y + 141,
  });
}

export function createCaves(
  scene: Scene, camera: ArcRotateCamera, terrain: Terrain, shadows: ShadowGenerator,
): void {
  const material = new StandardMaterial("sandstone", scene);
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  material.specularColor.setAll(0);
  const cutaway = material.clone("sandstone-cutaway");
  const cut = new Plane(0, 0, 1, 0);
  cutaway.clipPlane = cut;
  const original = sandstone().mesh("sand-cave", scene);
  const caves = CAVES.map((site, index) => {
    const mesh = index ? original.clone("sand-cave-" + index) : original;
    const y = terrain.getHeightAt(site.x, site.z);
    mesh.position.set(site.x, y, site.z);
    mesh.rotation.y = site.yaw;
    mesh.material = material;
    mesh.freezeWorldMatrix();
    registerCave(terrain, site, y);
    shadows.addShadowCaster(mesh);
    return mesh;
  });

  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget();
    const ray = camera.position.subtract(target);
    const lengthSquared = Math.max(1, ray.lengthSquared());
    ray.normalizeToRef(cut.normal);
    cut.d = -Vector3.Dot(cut.normal, target) - 16;
    for (const mesh of caves) {
      const offset = mesh.position.subtract(target);
      mesh.setEnabled(offset.lengthSquared() < (scene.fogEnd + 250) ** 2);
      if (!mesh.isEnabled()) continue;
      const inside = offset.lengthSquared() < 166 ** 2;
      mesh.material = inside ? cutaway : material;
      offset.y += 56;
      const t = Math.max(0, Math.min(1, Vector3.Dot(offset, ray) / lengthSquared));
      const distance = offset.subtract(ray.scale(t)).length();
      mesh.visibility = inside ? 1 : 0.07 + 0.93 * smoothstep(119, 166, distance);
    }
  });
}
