import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom, smoothstep } from "../../MapLayout";
import type { Terrain } from "../../Terrain";

interface Site {
  x: number;
  z: number;
  yaw: number;
}

type Face = [Vector3, Vector3, Vector3, Vector3];
const ARCH_CENTER = 24;
const DOOR_RADIUS = 35;
const WALL_RADIUS = 92;
const JAMB = 42;
const INK = 0x263e5c;

// One faceted, vertex-coloured mesh for all of the masonry and fittings.
class IglooModel {
  private readonly positions: number[] = [];
  private readonly indices: number[] = [];
  private readonly colors: number[] = [];

  face(points: Face, color: number, shade = 1): void {
    const start = this.positions.length / 3;
    for (const p of points) {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(
        (color >> 16) * shade / 255,
        ((color >> 8) & 255) * shade / 255,
        (color & 255) * shade / 255,
        1,
      );
    }
    this.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }

  block(front: Face, back: Face, color: number, bevel = true, brightness = 1): void {
    this.face([back[3], back[2], back[1], back[0]], color, brightness * 0.78);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face([front[i], back[i], back[j], front[j]], color, brightness * 0.86);
    }
    if (!bevel) {
      this.face(front, color, brightness);
      return;
    }
    // Inset the face of each brick to catch a highlight above a blue seam.
    const inset = front.map((point, i) => {
      const middle = Vector3.Lerp(point, front[(i + 2) % 4], 0.045);
      return middle.add(point.subtract(back[i]).normalize().scale(0.85));
    }) as Face;
    this.face(inset, color);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const shade = i === 2 ? 1.08 : 0.74;
      this.face([front[i], front[j], inset[j], inset[i]], color, shade);
    }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, brightness = 1): void {
    const end = (depth: number): Face => [
      new Vector3(x - w / 2, y, depth),
      new Vector3(x + w / 2, y, depth),
      new Vector3(x + w / 2, y + h, depth),
      new Vector3(x - w / 2, y + h, depth),
    ];
    this.block(end(z - d / 2), end(z + d / 2), color, false, brightness);
  }

  mesh(name: string, scene: Scene, material: StandardMaterial): Mesh {
    const data = new VertexData();
    data.positions = this.positions;
    data.indices = this.indices;
    data.colors = this.colors;
    data.normals = [];
    VertexData.ComputeNormals(data.positions, data.indices, data.normals);
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.material = material;
    return mesh;
  }
}

function buildDome(model: IglooModel): void {
  const random = createRandom(967);
  const ice = [0xc4e6ff, 0xe1f5ff, 0xd4efff, 0xbddff7, 0xe5f6ff];
  // Each ring ends halfway through the thickness of the arched door frames.
  const courses = [
    [-3, 100], [11, 99], [24, 97], [37, 92], [49, 84], [58, 76],
    [66, 66], [75, 52], [82, 34], [86, 14], [87, 0],
  ];
  for (let row = 0; row < courses.length - 1; row++) {
    const count = Math.max(5, Math.round(courses[row][1] / 9));
    for (const half of [0, Math.PI]) {
      const point = (level: number, index: number, thickness: number): Vector3 => {
        const [y, radius] = courses[level];
        const rise = Math.max(0, y - ARCH_CENTER);
        const edge = Math.sqrt(Math.max(0, JAMB ** 2 - rise ** 2));
        const r = Math.max(0, radius - thickness);
        const start = r > 0 ? Math.asin(edge / r) : 0;
        const t = Math.min(1, Math.max(0, (index - (row % 2) * 0.5) / count));
        const angle = half + start + (Math.PI - 2 * start) * t;
        return new Vector3(Math.sin(angle) * r, y, -Math.cos(angle) * r);
      };
      for (let i = 0; i < count + row % 2; i++) {
        const face = (depth: number): Face => [
          point(row, i, depth), point(row, i + 1, depth),
          point(row + 1, i + 1, depth), point(row + 1, i, depth),
        ];
        const color = row >= 7 ? 0xf7fdff : ice[Math.floor(random() * ice.length)];
        model.block(face(0), face(13), color, row < 8);
      }
    }
  }
}

function buildTunnel(model: IglooModel, side: number): void {
  for (let section = 0; section < 4; section++) {
    const z = 143 - section * 23;
    const outer = section === 0 ? 51 : 49;
    const color = section === 0 ? 0xf3fcff : 0xc4e5ff;
    const brick = (face: (depth: number) => Face): void => {
      model.block(face(side * z), face(side * (z - 23)), color);
    };
    for (const [left, right] of [[-outer, -DOOR_RADIUS], [DOOR_RADIUS, outer]]) {
      for (const y of [-2, 11]) {
        brick((d) => [
          new Vector3(-side * left, y, d), new Vector3(-side * right, y, d),
          new Vector3(-side * right, y + 13, d), new Vector3(-side * left, y + 13, d),
        ]);
      }
    }
    for (let i = 0; i < 11; i++) {
      brick((d) => {
        const p = (step: number, radius: number): Vector3 => {
          const angle = Math.PI * step / 11;
          return new Vector3(side * Math.cos(angle) * radius, ARCH_CENTER + Math.sin(angle) * radius, d);
        };
        return [p(i, DOOR_RADIUS), p(i + 1, DOOR_RADIUS), p(i + 1, outer), p(i, outer)];
      });
    }
  }
  for (const x of [-43, 43]) {
    model.box(x, 16, side * 147, 11, 3, 10, INK);
    model.box(x, 19, side * 147, 8, 11, 8, 0xff8424, 2.1);
    model.box(x, 30, side * 147, 12, 3, 11, INK);
    model.box(x, 33, side * 147, 7, 2, 7, 0xf6fcff);
  }
}

function buildFlag(model: IglooModel): void {
  model.box(0, 84, 0, 3, 55, 3, INK);
  model.box(0, 138, 0, 5, 4, 5, 0xffb332);
  const fold = [
    [0, 111, 0, 25], [13, 112, 4, 23], [17, 113, 3, 21], [31, 116, -1, 12], [47, 124, 5, 0],
  ];
  for (let i = 1; i < fold.length; i++) {
    const [x, y, z, h] = fold[i - 1];
    const [dx, dy, dz, dh] = fold[i];
    const face: Face = [
      new Vector3(x, y, z), new Vector3(dx, dy, dz),
      new Vector3(dx, dy + dh, dz), new Vector3(x, y + h, z),
    ];
    const color = i === 2 ? 0xfff5da : 0xff4912;
    model.face(face, color, 1.95);
    model.face([face[3], face[2], face[1], face[0]], color, 1.95);
  }
}

// The woven star marks the heart of the shelter.
function buildRug(scene: Scene, material: StandardMaterial): Mesh {
  const rug = new IglooModel();
  const cream = 0xffdfa1;
  const vermilion = 0xd34e26;
  for (let i = 0; i < 16; i++) {
    const point = (step: number, radius: number): Vector3 => {
      const angle = step * Math.PI / 8;
      return new Vector3(radius * Math.sin(angle), 0.4, -radius * Math.cos(angle));
    };
    const band = (a: number, b: number, color: number): void => {
      rug.face([point(i, a), point(i, b), point(i + 1, b), point(i + 1, a)], color);
    };
    const start = point(i, i % 2 ? 16 : 37);
    const end = point(i + 1, i % 2 ? 37 : 16);
    rug.face([point(i, 0), start, end, point(i, 0)], cream);
    rug.face([start, point(i, 41), point(i + 1, 41), end], vermilion);
    band(41, 45, INK);
    band(45, 49, cream);
    band(49, 57, i % 2 ? vermilion : 0xec7634);
    band(57, 60, INK);
  }
  return rug.mesh("igloo-rug", scene, material);
}

function registerShelter(terrain: Terrain, site: Site, y: number): void {
  const sin = Math.sin(site.yaw);
  const cos = Math.cos(site.yaw);
  const wall = (x: number, z: number): void => {
    terrain.addCollisionObstacle({
      x: site.x + x * cos + z * sin,
      z: site.z - x * sin + z * cos,
      radius: 8,
      minY: y - 3,
      maxY: y + 42,
    });
  };
  const opening = Math.asin(JAMB / WALL_RADIUS);
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 18; i++) {
      const t = opening + (Math.PI - 2 * opening) * i / 18;
      wall(side * WALL_RADIUS * Math.sin(t), WALL_RADIUS * Math.cos(t));
    }
    for (let z = 62; z <= 136; z += 12) {
      wall(JAMB, side * z);
      wall(-JAMB, side * z);
    }
    terrain.addMeteorShelter({
      x: site.x + side * 106 * sin,
      z: site.z + side * 106 * cos,
      yaw: site.yaw,
      rectangular: true,
      roofHalfWidth: 51, roofHalfDepth: 37,
      safeHalfWidth: DOOR_RADIUS, safeHalfDepth: 37,
      roofHeight: y + 72,
    });
  }
  terrain.addMeteorShelter({
    ...site,
    roofHalfWidth: 100, roofHalfDepth: 100,
    safeHalfWidth: 86, safeHalfDepth: 94,
    roofHeight: y + 87,
  });
}

export function createIgloos(
  scene: Scene,
  terrain: Terrain,
  shadows: ShadowGenerator,
  sites: readonly Site[],
): void {
  if (!sites.length) return;
  const model = new IglooModel();
  buildDome(model);
  buildTunnel(model, -1);
  buildTunnel(model, 1);
  buildFlag(model);
  const material = new StandardMaterial("igloo-snow", scene);
  material.specularColor.setAll(0.08);
  const interior = new StandardMaterial("igloo-interior", scene);
  interior.specularColor.setAll(0.04);
  interior.emissiveColor.set(0.16, 0.095, 0.04);
  const cut = new Plane(0, 0, 1, 0);
  interior.clipPlane = cut;
  const original = model.mesh("igloo", scene, material);
  const rug = buildRug(scene, material);
  const shelters = sites.map((site, index) => {
    const { x, z, yaw } = site;
    const y = terrain.getHeightAt(x, z);
    const mesh = index === 0 ? original : original.clone(`igloo-${index}`);
    const floor = index === 0 ? rug : rug.clone(`igloo-rug-${index}`);
    for (const part of [mesh, floor]) {
      part.position.set(x, y, z);
      part.rotation.y = yaw;
      part.freezeWorldMatrix();
    }
    shadows.addShadowCaster(mesh);
    registerShelter(terrain, site, y);
    return { mesh, floor };
  });

  // Cut away the near wall inside a dome. Once outside, fade any shelter
  // between the dinosaur and the camera until it clears the line of sight.
  scene.onBeforeRenderObservable.add(() => {
    const camera = scene.activeCamera;
    if (!(camera instanceof ArcRotateCamera)) return;
    const target = camera.getTarget();
    const sight = camera.position.subtract(target);
    const lengthSquared = Math.max(1, sight.lengthSquared());
    sight.normalizeToRef(cut.normal);
    cut.d = -Vector3.Dot(cut.normal, target) - 9;
    for (const { mesh, floor } of shelters) {
      const distanceSquared = Vector3.DistanceSquared(camera.position, mesh.position);
      mesh.setEnabled(distanceSquared < (scene.fogEnd + 200) ** 2);
      floor.setEnabled(distanceSquared < 1200 ** 2);
      if (!mesh.isEnabled()) continue;
      const offset = mesh.position.subtract(target);
      if (offset.lengthSquared() < 155 ** 2) {
        mesh.material = interior;
        mesh.visibility = 1;
        continue;
      }
      mesh.material = material;
      const t = Math.min(1, Math.max(0, Vector3.Dot(offset, sight) / lengthSquared));
      const local = offset.subtract(sight.scale(t));
      const along = Math.sin(mesh.rotation.y) * local.x + Math.cos(mesh.rotation.y) * local.z;
      const distance = Math.sqrt(local.lengthSquared() - 0.49 * along ** 2);
      mesh.visibility = 0.08 + 0.92 * smoothstep(97, 122, distance);
    }
  });
}
