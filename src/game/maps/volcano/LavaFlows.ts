import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { createRandom } from "../../MapLayout";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import type { HazardWorld } from "../../HazardWorld";
import { extractWorldCollisionSurface } from "../../MeshCollisionSurface";
import { TERRAIN_GRID_STEP, type TerrainSurface } from "../../Terrain";

// Triangle IDs in volcano.glb. The apron (481–487) is a horizontal sheet,
// independent of the actual terrain. Replace it before building colliders.
const LAVA_FACES = [
  [86, 89],
  [122, 133],
  [205, 206],
  [426, 442],
  [450, 451],
  [466, 468],
  [470, 476],
  [488, 521],
];
const RUNS = [
  { angle: -Math.PI * 0.75, length: 3200, width: 154, phase: 0.3 },
  { angle: -Math.PI / 2.18, length: 2665, width: 117, phase: 2.1 },
  { angle: -Math.PI * 0.97, length: 1460, width: 94, phase: 4.4, spillway: true },
];

interface BankPoint {
  x: number;
  z: number;
  bank: number;
  cooling?: number;
}

type XZ = Pick<BankPoint, "x" | "z">;
const side = (a: XZ, b: XZ, p: XZ) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

// Cut the supporting face itself. A triangle never spans a ridge, even on
// the steep cone, and every new edge remains on the original plane.
function clip(points: Vector3[], a: XZ, b: XZ): Vector3[] {
  const output: Vector3[] = [];
  let prev = points[points.length - 1];
  if (!prev) return output;
  let d = side(a, b, prev);
  for (const p of points) {
    const next = side(a, b, p);
    if (next >= 0 !== d >= 0) output.push(Vector3.Lerp(prev, p, d / (d - next)));
    if (next >= 0) output.push(p);
    prev = p;
    d = next;
  }
  return output;
}

class LavaSurface {
  banks: XZ[] = [];
  positions: number[] = [];
  uvs: number[] = [];

  project(
    a: BankPoint,
    b: BankPoint,
    c: BankPoint,
    terrain: TerrainSurface,
    mountain: Vector3[][],
    ground: boolean,
  ) {
    let area = side(a, b, c);
    if (Math.abs(area) < 0.001) return;
    if (area < 0) {
      [b, c] = [c, b];
      area = -area;
    }
    const minX = Math.min(a.x, b.x, c.x),
      maxX = Math.max(a.x, b.x, c.x);
    const minZ = Math.min(a.z, b.z, c.z),
      maxZ = Math.max(a.z, b.z, c.z);
    const cut = (face: Vector3[]) => {
      const points = clip(clip(clip(face, a, b), b, c), c, a);
      for (let i = 2; i < points.length; i++) {
        const triangle = [points[0], points[i - 1], points[i]];
        if (Math.abs(side(triangle[0], triangle[1], triangle[2])) < 0.001) continue;
        for (const p of triangle) {
          this.positions.push(p.x, p.y, p.z);
          const bank =
            (side(b, c, p) * a.bank + side(c, a, p) * b.bank + side(a, b, p) * c.bank) / area;
          const cooling =
            (side(b, c, p) * (a.cooling ?? 0) +
              side(c, a, p) * (b.cooling ?? 0) +
              side(a, b, p) * (c.cooling ?? 0)) /
            area;
          this.uvs.push(bank, cooling);
        }
      }
    };
    for (const face of mountain) {
      if (
        face.every((p) => p.x < minX) ||
        face.every((p) => p.x > maxX) ||
        face.every((p) => p.z < minZ) ||
        face.every((p) => p.z > maxZ)
      )
        continue;
      cut(face);
    }
    if (!ground) return;
    // Babylon GroundMesh splits each grid square from NW (+Z) to SE.
    const step = TERRAIN_GRID_STEP;
    const at = (x: number, z: number) => new Vector3(x, terrain.getHeightAt(x, z), z);
    for (let x = Math.floor(minX / step) * step; x < maxX; x += step) {
      for (let z = Math.floor(minZ / step) * step; z < maxZ; z += step) {
        const nw = at(x, z + step),
          se = at(x + step, z);
        cut([nw, at(x, z), se]);
        cut([nw, se, at(x + step, z + step)]);
      }
    }
  }

  build(
    scene: Scene,
    terrain: TerrainSurface,
    material: ShaderMaterial,
    hazards: HazardWorld,
    name: string,
    baked = false,
  ) {
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = new Float32Array(this.positions);
    data.indices = Array.from({ length: this.positions.length / 3 }, (_, i) => i);
    data.uvs = this.uvs;
    data.applyToMesh(mesh);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    // Keep the narrow-phase contact test local even for the large lava lake.
    const positions = data.positions;
    const batch = 9 * 128;
    for (let i = 0; i < positions.length; i += batch) {
      hazards.add({
        kind: "lava",
        source: baked ? "volcano-baked" : "volcano-flow",
        shape: {
          type: "triangle-soup",
          positions: positions.subarray(i, i + batch),
          thickness: baked ? 6 : 2.5,
        },
      });
    }
    if (this.banks.length) addBasalt(scene, this.banks, terrain);
    return mesh;
  }
}

function createRun(
  terrain: TerrainSurface,
  mountain: Vector3[][],
  crater: Vector3,
  run: (typeof RUNS)[number],
) {
  const surface = new LavaSurface();
  const { angle, length, width, phase } = run;
  const dx = Math.cos(angle),
    dz = Math.sin(angle);
  let prev: BankPoint[] | undefined;
  const row = (s: number, shift: number, halfWidth: number) => {
    const t = Math.min(1, s / length);
    const bend =
      Math.sin(t * Math.PI * 5 + phase) * (20 + t * 135) + Math.sin(t * 38 + phase) * t * 29;
    const points = [-1, 1].map((bank) => {
      const offset = bend + shift + bank * halfWidth;
      return {
        x: crater.x + dx * s - dz * offset,
        z: crater.z + dz * s + dx * offset,
        bank,
        cooling: Math.max(0, (s - length) / width - 0.55) * 1.52,
      };
    });
    if (prev) {
      surface.project(prev[0], points[0], points[1], terrain, mountain, !run.spillway && s > 1150);
      surface.project(prev[0], points[1], prev[1], terrain, mountain, !run.spillway && s > 1150);
    }
    if (s > 1850 && halfWidth > 0) surface.banks.push(...points);
    prev = points;
  };
  const count = Math.ceil(length / 52);
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    row(
      t * length,
      0,
      width *
        (0.19 + 0.32 * t) *
        (0.97 + 0.13 * Math.sin(i * 0.65 + phase) + 0.095 * Math.sin(i * 2.61)),
    );
  }
  if (run.spillway) return surface;
  // Unequal lobes spread into a cooling fan, narrowing to a rounded nose.
  for (const [s, shift, r] of [
    [0.21, -0.09, 0.64],
    [0.42, -0.04, 0.69],
    [0.61, 0.11, 0.59],
    [0.74, 0.1, 0.44],
    [0.85, 0.02, 0.41],
    [0.98, -0.02, 0.36],
    [1.09, -0.07, 0.24],
    [1.14, -0.09, 0.11],
    [1.16, -0.1, 0],
  ]) {
    row(length + s * width, shift * width, r * width);
  }
  return surface;
}

function createApron(terrain: TerrainSurface, crater: Vector3) {
  const surface = new LavaSurface();
  const center = { x: crater.x - 1870, z: crater.z - 225, bank: 0 };
  // Follow the two western spillways and the outcrop between them.
  const rim = [
    [500, -675],
    [170, -726],
    [40, -680],
    [-82, -715],
    [-196, -628],
    [-214, -532],
    [-324, -484],
    [-422, -343],
    [-406, -216],
    [-530, -132],
    [-549, 5],
    [-505, 105],
    [-572, 221],
    [-543, 339],
    [-432, 416],
    [-371, 552],
    [-272, 591],
    [-190, 563],
    [-105, 689],
    [51, 730],
    [172, 689],
    [250, 611],
    [365, 647],
    [445, 274],
    [516, -243],
  ].map(([x, z]) => ({ x: center.x + x, z: center.z + z, bank: x > 340 ? 0 : 1 }));
  surface.banks.push(...rim.filter((p) => p.bank > 0));
  rim.forEach((p, i) => surface.project(center, p, rim[(i + 1) % rim.length], terrain, [], true));
  return surface;
}

export function createLavaFlows(
  scene: Scene,
  terrain: TerrainSurface,
  meshes: Mesh[],
  crater: Vector3,
  hazards: HazardWorld,
) {
  const material = createMaterial(scene, crater);
  const flows: Mesh[] = [];
  const source = meshes[0];
  const indices = source?.getIndices();
  if (source?.getTotalVertices() === 1188 && indices?.length === 1566) {
    // Embed just the foot of the cone. Its long, level bottom edges
    // otherwise leave a narrow gap above the rolling ground at the outlets.
    const vertices = source.getVerticesData(VertexBuffer.PositionKind)!;
    const world = source.computeWorldMatrix(true),
      inverse = world.clone().invert();
    const bottom = source.getBoundingInfo().boundingBox.minimumWorld.y;
    for (let i = 0; i < vertices.length; i += 3) {
      const p = Vector3.TransformCoordinates(Vector3.FromArray(vertices, i), world);
      if (p.y > bottom + 1) continue;
      p.y = Math.min(p.y, terrain.getHeightAt(p.x, p.z) - 6);
      Vector3.TransformCoordinates(p, inverse).toArray(vertices, i);
    }
    source.setVerticesData(VertexBuffer.PositionKind, vertices);
    const baked = new LavaSurface();
    const triangles = extractWorldCollisionSurface([source]);
    for (const [first, last] of LAVA_FACES) {
      baked.positions.push(...triangles.subarray(first * 9, (last + 1) * 9));
    }
    baked.uvs = new Array((baked.positions.length / 3) * 2).fill(0);
    flows.push(baked.build(scene, terrain, material, hazards, "baked-volcano-lava", true));
    source.setIndices([...indices.slice(0, 481 * 3), ...indices.slice(488 * 3)]);
    flows.push(
      createApron(terrain, crater).build(scene, terrain, material, hazards, "volcano-lava-apron"),
    );
  }
  const collision = extractWorldCollisionSurface(meshes);
  terrain.addCollisionTriangleSurface(collision);
  const mountain: Vector3[][] = [];
  for (let i = 0; i < collision.length; i += 9) {
    const face = [0, 3, 6].map((offset) => Vector3.FromArray(collision, i + offset));
    if (side(face[0], face[1], face[2]) > 0.01) mountain.push(face);
  }
  RUNS.forEach((run, i) => {
    flows.push(
      createRun(terrain, mountain, crater, run).build(
        scene,
        terrain,
        material,
        hazards,
        `volcano-lava-flow-${i}`,
      ),
    );
  });
  return { flows, material };
}

// World-space coordinates keep the current continuous over every cut.
// Large facets of floating crust move slower than the hot seams between them.
function createMaterial(scene: Scene, crater: Vector3) {
  const material = new ShaderMaterial(
    "molten-basalt",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldViewProjection;
      uniform vec3 crater;
      varying vec3 local;
      varying vec2 bank;
      void main(){
        local = position-crater;
        bank = uv;
        gl_Position = worldViewProjection * vec4(position,1.);
      }`,
      fragmentSource: `
      precision highp float;
      varying vec3 local;
      varying vec2 bank;
      uniform float time;
      float hash(vec2 p){
        vec3 q = fract(p.xyx*vec3(.1031,.103,.0973));
        q += dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        vec2 d=f.x+f.y<1. ? vec2(0.) : vec2(1.);
        vec2 w=abs(f-d);
        return hash(i+d)*(1.-w.x-w.y)+hash(i+vec2(1.-d.x,d.y))*w.x+hash(i+vec2(d.x,1.-d.y))*w.y;
      }
      void main(){
        float r=length(local.xz);

        // Dominant radial direction across the south and west spillways.
        float across=(local.x-local.z)*.032;
        float along=(r-local.y*.72)*.013;
        vec2 p=vec2(across,along);
        p.y += smoothstep(2120.,2420.,-local.y)*noise(local.xz*.017)*1.3;
        p.x+=noise(p*.57)*1.2;
        float core=noise(p-vec2(0.,time*.95));
        float cells=noise(p*1.85-vec2(0.,time*1.55));
        float edge=max(abs(bank.x),bank.y)+.34*(noise(local.xz*.037)-.45);
        float temp=core*.72+cells*.28+.12*(1.-edge)-smoothstep(.47,1.05,edge)*.61;
        vec3 color=vec3(.225,.141,.165);
        color=mix(color,vec3(.48,.146,.104),smoothstep(.12,.16,temp));
        color=mix(color,vec3(.89,.215,.064),smoothstep(.28,.31,temp));
        color=mix(color,vec3(1.,.36,.045),smoothstep(.44,.49,temp));
        color=mix(color,vec3(1.,.58,.073),smoothstep(.61,.66,temp));
        color=mix(color,vec3(1.,.83,.24),smoothstep(.76,.82,temp));
        gl_FragColor=vec4(color,1.);
      }`,
    },
    { attributes: ["position", "uv"], uniforms: ["worldViewProjection", "time", "crater"] },
  );
  material.setVector3("crater", crater);
  material.setFloat("time", 0);
  material.backFaceCulling = false;
  // Raster depth bias instead of lifting the geometry into the air.
  material.zOffset = -1;
  material.zOffsetUnits = -2;
  return material;
}

// Closed, low basalt chips interrupt the flat silhouette at the banks.
// Batch each run into one static vertex-coloured mesh.
function addBasalt(scene: Scene, banks: XZ[], terrain: TerrainSurface) {
  const random = createRandom(0x4c415641 + banks.length);
  const unit = VertexData.CreateIcoSphere({ subdivisions: 1, flat: true });
  const positions: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  for (const point of banks) {
    if (random() < 0.51) continue;
    const radius = 4 + random() * 9;
    for (let i = 0; i < 5; i++) {
      const angle = random() * Math.PI * 2;
      const x = point.x + Math.cos(angle) * radius * i * 0.82;
      const z = point.z + Math.sin(angle) * radius * i * 0.82;
      const y = terrain.getHeightAt(x, z);
      const size = radius / (1 + i * 0.59);
      const height = size * (0.25 + random() * 0.48);
      const offset = positions.length / 3;
      const warm = random();
      for (let j = 0; j < unit.positions!.length; j += 3) {
        const a = unit.positions![j] * size * 1.32,
          b = unit.positions![j + 2] * size;
        positions.push(
          x + a * Math.cos(angle) - b * Math.sin(angle),
          y + unit.positions![j + 1] * height,
          z + a * Math.sin(angle) + b * Math.cos(angle),
        );
        const light = 0.71 + 0.24 * unit.normals![j + 1] + 0.17 * unit.normals![j];
        colors.push((0.29 + 0.15 * warm) * light, 0.21 * light, 0.235 * light, 1);
      }
      for (const idx of unit.indices!) indices.push(idx + offset);
    }
  }
  const mesh = new Mesh("cooling-basalt", scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.colors = colors;
  data.applyToMesh(mesh);
  const material = new StandardMaterial("basalt-chips", scene);
  material.disableLighting = true;
  material.emissiveColor = Color3.White();
  mesh.material = material;
  mesh.isPickable = false;
  mesh.freezeWorldMatrix();
}
