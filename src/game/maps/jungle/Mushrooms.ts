import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { Batch } from "../../Scenery";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { CAP_RADIUS, MUSHROOMS } from "./JungleLayout";

type Point = [number, number, number];
const TAU = 2 * Math.PI;
const RIM = 76;
const DOME = 38;
const CAP_ROWS = [0, 21, 46, 67, 79, CAP_RADIUS];
const capHeight = (radius: number) => RIM + DOME * (1 - (radius / CAP_RADIUS) ** 2);

function mushroom(): Facets {
  const m = new Facets();
  const random = createRandom(692);
  m.loft(13, [[-5, 20, 21], [7, 16, 16], [33, 9, 10, -2, 1], [58, 10, 10], [75, 17, 17]], 0xffd298);
  m.loft(17, [[47, 17, 17], [50, 16, 16], [57, 10, 10]], 0xffb856, 0.23);
  const ring = (angle: number, r: number, y: number): Point =>
    [Math.cos(angle) * r, y, Math.sin(angle) * r];
  const cap = (angle: number, r: number, lift = 0): Point =>
    ring(angle, r, capHeight(r) + lift);

  // Gold pleated gills fold up into a thick vermilion lip.
  const colors = [0xffac35, 0xff8a21, 0xff681c, 0xf74911, 0xca340d];
  for (let i = 0; i < 48; i++) {
    const a = i * TAU / 48, b = (i + 1) * TAU / 48;
    const root = ring(a, 9, 66), next = ring(b, 9, 66);
    const edge = ring(a, 82, 70), end = ring(b, 82, 70);
    const rib = ring((a + b) / 2, 74, 65);
    m.triangle(root, next, rib, 0xffda64, 2.65);
    m.triangle(root, rib, edge, 0xffb435, 2.1);
    m.triangle(next, end, rib, 0xff8527, 1.5);
    m.triangle(rib, end, edge, 0xffd86c, 1.95);
    m.triangle(edge, end, cap(a, CAP_RADIUS), 0xeb4b12);
    m.triangle(end, cap(b, CAP_RADIUS), cap(a, CAP_RADIUS), 0xff6123);
    for (let j = 0; j < colors.length; j++) {
      const lo = CAP_ROWS[j], hi = CAP_ROWS[j + 1];
      const value = 0.98 + random() * 0.24;
      if (lo) m.triangle(cap(a, hi), cap(b, lo), cap(a, lo), colors[j], value);
      m.triangle(cap(a, hi), cap(b, hi), cap(b, lo), colors[j], value);
    }
  }

  // Pale scales follow the slope of the cap, including the steep outer band.
  for (const [count, r, size] of [[6, 29, 10], [11, 54, 8], [19, 71, 5]]) {
    for (let i = 0; i < count; i++) {
      const a = (i + random() * 0.31) * TAU / count;
      const radius = size * (0.64 + random() * 0.48);
      const point = (j: number) => cap(a + radius / r * Math.sin(j * TAU / 8), r + radius * Math.cos(j * TAU / 8), 0.4);
      for (let j = 0; j < 8; j++) m.triangle(point(j), point(j + 1), cap(a, r, 2.6), 0xffe798, 1.35);
    }
  }
  for (let i = 0; i < 15; i++) {
    const [x, , z] = ring(i * 2.4, 16 + random() * 7, 0);
    const h = 2 + random() ** 2 * 12;
    m.loft(6, [[-1, 1.3, 1.3, x, z], [h, 0.9, 0.9, x, z]], 0xffefbe);
    m.loft(7, [[h, 4, 4, x, z], [h + 2.4, 2.9, 3, x, z], [h + 3, 1, 1, x, z]], 0xff8226);
  }
  return m;
}

export function createMushrooms({ scene, shadows, camera }: MapContext, terrain: Terrain): void {
  const source = mushroom().mesh("rain-cap", scene);
  const material = new StandardMaterial("amber-gills", scene);
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  material.specularColor.setAll(0.085);
  material.emissiveColor.set(0.12, 0.055, 0.02);
  const caps = new Batch(source, material);
  shadows.addShadowCaster(source);
  for (const { x, z, y } of MUSHROOMS) {
    terrain.addCollisionObstacle({ x, z, minY: y - 6, maxY: y + RIM, radius: 14 });
    // The bolt should touch the sloping cap even near its outer edge.
    for (const r of CAP_ROWS.slice(1)) {
      terrain.addMeteorShelter({
        x, z, yaw: 0, roofHalfWidth: r, roofHalfDepth: r,
        safeHalfWidth: r, safeHalfDepth: r, roofHeight: y + capHeight(r),
      });
    }
  }

  // Only one shelter is ever close enough to cast light onto the player.
  const glow = new PointLight("gill-light", Vector3.Zero(), scene);
  glow.range = 106;
  glow.diffuse.set(1, 0.61, 0.16);
  glow.specular.setAll(0);
  glow.excludedMeshes = [source];

  // A normal low orbit can see the gills. Cut away the cap on a high orbit
  // and the stalk only when it would hide the player.
  const plane = new Plane(0, 1, 0, -10000);
  material.clipPlane = plane;
  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget();
    glow.intensity = 0;
    for (const [i, site] of MUSHROOMS.entries()) {
      const d2 = (site.x - target.x) ** 2 + (site.z - target.z) ** 2;
      if (d2 > (scene.fogEnd + camera.radius + CAP_RADIUS) ** 2) continue;
      caps.add({ ...site, yaw: i * 2.4, width: 1, height: 1, depth: 1 }, 1);
      if (d2 < 580 ** 2) {
        glow.position.set(site.x, site.y + 48, site.z);
        glow.intensity = 0.94;
      }
    }
    caps.upload();
    const ray = camera.position.subtract(target);
    const length = Math.max(1, ray.x ** 2 + ray.z ** 2);
    const blocked = MUSHROOMS.some(site => {
      const x = site.x - target.x, z = site.z - target.z;
      const t = Math.min(1, Math.max(0, (x * ray.x + z * ray.z) / length));
      const stalk = (x - ray.x * t) ** 2 + (z - ray.z * t) ** 2 < 24 ** 2 && t > 0;
      const k = (site.y + RIM - target.y) / ray.y;
      return stalk || (k > 0 && k < 1 && (x - ray.x * k) ** 2 + (z - ray.z * k) ** 2 < (CAP_RADIUS + 8) ** 2);
    });
    ray.normalizeToRef(plane.normal);
    plane.d = -Vector3.Dot(plane.normal, target) - (blocked ? 8 : camera.radius);
  });
}
