import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import type { PlayerTraversal } from "../../Player";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { TerrainTraversal } from "../../TerrainTraversal";

export const LOG = { start: 1920, end: 2960, z: 1650, base: 16, rise: 300, radius: 42 };
const length = LOG.end - LOG.start;
const slope = LOG.rise / length;
type Point = [number, number, number];

function axis(x: number): number {
  return LOG.base + (x - LOG.start) * slope;
}

// A worn crown with a broad, gently curved tread and rounded shoulders.
function crown(side: number): number {
  return LOG.radius * Math.cbrt(1 - (Math.abs(side) / LOG.radius) ** 3);
}

function barkPoint(x: number, angle: number, lift: number): Point {
  const c = Math.cos(angle), s = Math.sin(angle);
  const dy = c > 0 ? crown(s * LOG.radius) : c * LOG.radius;
  return [x, axis(x) + dy + c * lift, LOG.z + s * (LOG.radius + lift)];
}

function bark(m: Facets): void {
  const random = createRandom(9226);
  const colors = [0x80392a, 0x984527, 0xb7532b, 0x9d4526, 0x733124, 0xa24b2b];
  const strips = 32;
  const step = 2 * Math.PI / strips;
  const ribs = Array.from({ length: strips }, (_, i) => {
    const angle = (i - 0.5) * step;
    const worn = Math.cos(angle) > 0.89;
    const tone = worn ? (i % 2 ? 0xd88a4f : 0xc3743f) : colors[Math.floor(random() * colors.length)];
    return { angle, worn, tone };
  });

  // Paired vertices define a narrow bark furrow followed by a wider plate.
  // Run the grain past the station boundaries so there are no transverse bands.
  let last: Point[] = [];
  for (let row = 0; row <= 26; row++) {
    const ring: Point[] = [];
    for (const { angle, worn } of ribs) {
      const x = LOG.start + length * row / 26 + (random() - 0.5) * (row === 26 ? 4 : 25);
      const a = angle + 0.046 * Math.sin(x / 74 + 3 * angle) + random() * 0.033;
      const relief = worn ? 0.36 : 1;
      ring.push(barkPoint(x, a, -1.55 * relief), barkPoint(x, a + 0.043, (0.6 + 1.3 * random()) * relief));
    }
    for (let i = 0; i < last.length; i++) {
      const j = (i + 1) % ring.length;
      const rib = ribs[Math.floor(i / 2)];
      const color = i % 2 ? rib.tone : rib.worn ? 0x9e522d : 0x552323;
      const shade = 0.85 + random() * 0.27;
      m.triangle(last[i], ring[i], last[j], color, shade);
      m.triangle(last[j], ring[i], ring[j], color, shade * (0.9 + random() * 0.22));
    }
    if (row === 0 || row === 26) {
      const x = row === 0 ? LOG.start : LOG.end;
      for (let i = 0; i < ring.length; i++) {
        m.triangle(ring[i], ring[(i + 1) % ring.length], [x, axis(x), LOG.z], 0xca8043);
      }
    }
    last = ring;
  }

  // Tapered checking in the bark and exposed streaks of gold sapwood.
  for (let i = 0; i < 520; i++) {
    const x = LOG.start + random() * (length - 95), a = (random() - 0.5) * 4.5;
    const span = 8 + random() ** 2 * 85;
    const depth = Math.cos(a) > 0.89 ? 0.62 : 1.48;
    const tip = barkPoint(x + span, a + (random() - 0.5) * 0.08, depth);
    const mid = x + span * 0.36;
    const color = i % 4 === 0 ? 0xeb9951 : 0x642a1d;
    m.triangle(barkPoint(x, a, depth), tip, barkPoint(mid, a + 0.012 + random() * 0.043, depth + 0.24), color);
  }
}

function fern(m: Facets, x: number, y: number, z: number, size: number): void {
  for (let i = 0; i < 6; i++) {
    const angle = i * 2.4 + x;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const point = (t: number, lateral = 0): Point => [
      x + size * (t * dx - lateral * dz),
      y + size * (t * (2 - 1.4 * t) - 0.3 * Math.abs(lateral)),
      z + size * (t * dz + lateral * dx),
    ];
    for (let j = 0; j <= 6; j++) {
      const t = j * 0.14;
      const next = t + 0.14;
      m.triangle(point(t, -0.017), point(t, 0.017), point(next, -0.017), 0x8c9c25);
      m.triangle(point(t, 0.017), point(next, 0.017), point(next, -0.017), 0xb8cc38);
      if (j === 0) continue;
      for (const side of [-1, 1]) {
        const tip = point(t + 0.16, side * (0.23 - t * 0.16));
        m.triangle(point(t), point(next), tip, j < 4 ? 0x90a92e : 0xc4d945);
      }
    }
  }
}

function moss(m: Facets): void {
  const random = createRandom(8976);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 17; i++) {
      const x = LOG.start + 49 + random() * (length - 98);
      const angle = 0.74 + random() * 0.49;
      const width = 0.12 + random() * 0.29;
      const span = 14 + random() * 38;
      const ridge = barkPoint(x, side * angle, 4.5);
      const edge = Array.from({ length: 12 }, (_, j) => {
        const a = j * Math.PI / 6;
        const u = x + span * Math.cos(a), v = side * (angle + width * Math.sin(a));
        return { rim: barkPoint(u, v, 1 + random() * 2), base: barkPoint(u, v, -3) };
      });
      for (let j = 0; j < edge.length; j++) {
        const current = edge[j];
        const next = edge[(j + 1) % edge.length];
        const color = j < 6 ? 0x667322 : 0x9aa52b;
        m.triangle(ridge, current.rim, next.rim, color, 0.78 + random() * 0.42);
        m.triangle(current.rim, next.rim, current.base, 0x505d20);
        m.triangle(current.base, next.rim, next.base, 0x566322);
      }
      if (i % 3 === 0) fern(m, ...ridge, 7 + random() * 6);
      if (i % 2 === 0) {
        // A fringe of moss hangs down the shadowed face.
        for (let j = 0; j < 7; j++) {
          const u = x + span * (random() - 0.5);
          const tip = barkPoint(u + 1, side * 1.56, 1 + random() * 3);
          tip[1] -= random() * 16;
          m.triangle(barkPoint(u - 2, side * angle, 3), barkPoint(u + 2, side * angle, 3),
            tip, j % 2 ? 0x687528 : 0x53601d);
        }
      }
    }
  }
}

function brokenBranch(m: Facets, x: number, side: number, size: number): void {
  const ring = (i: number, t: number): Point => {
    const a = i * Math.PI / 4;
    const r = (1 - 0.49 * t) * size;
    return [x + r * Math.cos(a) + t * size, axis(x) + r * Math.sin(a) + size * (1 + 1.3 * t),
      LOG.z + side * (32 + t * size * (2.3 + (i % 3 === 1 ? 0.62 : 0)))];
  };
  const center: Point = [x + size, axis(x) + 2.3 * size, LOG.z + side * (32 + size * 2.2)];
  for (let i = 0; i < 8; i++) {
    const next = (i + 1) % 8;
    m.triangle(ring(i, 0), ring(next, 0), ring(i, 1), 0x793725);
    m.triangle(ring(i, 1), ring(next, 0), ring(next, 1), 0x9d492c);
    m.triangle(ring(i, 1), ring(next, 1), center, i % 2 ? 0xf3ae5f : 0xd88540);
  }
}

class LogTraversal extends TerrainTraversal {
  private readonly floor: Terrain;

  constructor(terrain: Terrain, start: PlayerTraversal["start"]) {
    super(terrain, start);
    this.floor = terrain;
  }

  override move(position: Vector3, direction: Vector3, distance: number, dt: number): void {
    const feet = position.y;
    super.move(position, direction, distance, dt);
    const { x, z } = position;
    const side = Math.abs(z - LOG.z);
    if (x < LOG.start || x > LOG.end || side > 36) return;
    const top = axis(x) + crown(side);
    // Only step onto the crown from a bank or land on it from above. Leaving
    // either edge starts the same gravity-driven fall as a ridge on the map.
    const step = 1.5 * distance + 0.1; // Maximum grade at the edge of the tread.
    if (feet < top - step || position.y > top + step) return;
    position.y = Math.max(this.floor.getHeightAt(x, z), top);
    this.reset();
  }
}

export function createFallenTree(
  { scene, camera, shadows }: MapContext, terrain: Terrain, start: PlayerTraversal["start"],
): PlayerTraversal {
  const tree = new Facets();
  bark(tree);
  moss(tree);
  brokenBranch(tree, 2110, -1, 9);
  brokenBranch(tree, 2335, 1, 11);
  brokenBranch(tree, 2550, -1, 8);
  brokenBranch(tree, 2725, 1, 12);
  const mesh = tree.mesh("fallen-redwood", scene);
  const wood = new StandardMaterial("redwood-heartwood", scene);
  wood.specularColor.setAll(0.025);
  wood.backFaceCulling = false;
  wood.twoSidedLighting = true;
  mesh.material = wood;
  mesh.freezeWorldMatrix();
  shadows.addShadowCaster(mesh);

  // Nested rows of short cylinders leave the ravine open beneath the curved
  // underside. The upper shell is inset so the walking rig can crest the ends.
  for (let x = LOG.start + 8; x < LOG.end; x += 16) {
    const y = axis(x);
    for (const [radius, bottom, top] of [[42, -13, 14], [32, -29, 23], [17, -39, 28]]) {
      terrain.addCollisionObstacle({ x, z: LOG.z, radius, minY: y + bottom, maxY: y + top });
    }
  }

  // When looking downhill keep the orbit above the incline behind the player.
  camera.onAfterCheckInputsObservable.add(() => {
    const target = camera.targetHost?.getAbsolutePosition() ?? camera.getTarget();
    if (target.x < LOG.start || target.x > LOG.end || Math.abs(target.z - LOG.z) > LOG.radius) return;
    if (target.y > axis(target.x) + 30) {
      camera.beta = Math.min(camera.beta, Math.atan2(1, slope * Math.cos(camera.alpha) + 0.05));
    }
  });

  // Project the sight line into a cross section that follows the sloping
  // axis. Only cut away the part in front of the dinosaur if it blocks view.
  const cutaway = wood.clone("fallen-redwood-cutaway");
  const cut = new Plane(0, 0, 1, 0);
  cutaway.clipPlane = cut;
  scene.onBeforeRenderObservable.add(() => {
    const target = camera.getTarget();
    const ray = camera.position.subtract(target);
    const y = target.y - axis(target.x), z = target.z - LOG.z;
    const dy = ray.y - slope * ray.x;
    const t = Math.min(1, -(y * dy + z * ray.z) / Math.max(0.001, dy * dy + ray.z ** 2));
    const x = target.x + t * ray.x;
    const blocked = t > 0 && x > LOG.start && x < LOG.end &&
      Math.hypot(y + t * dy, z + t * ray.z) < LOG.radius + 5;
    mesh.material = blocked ? cutaway : wood;
    ray.normalizeToRef(cut.normal);
    cut.d = -Vector3.Dot(cut.normal, target) - 12;
  });
  return new LogTraversal(terrain, start);
}
