import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom } from "./MapLayout";

type Point = [x: number, y: number, z: number];
type Ring = [y: number, xRadius: number, zRadius: number, x?: number, z?: number];
const GRASS_BLADES = 6;
const TAU = Math.PI * 2;

// All parts of one species share a vertex-coloured mesh and one material.
// Coordinates are in world units, with the root at the soil line.
export class Facets {
  private positions: number[] = [];
  private colors: number[] = [];
  private random = createRandom(415);

  triangle(a: Point, b: Point, c: Point, color: number, value = 1): void {
    this.positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      this.colors.push(
        ((color >> 16) * value) / 255,
        (((color >> 8) & 255) * value) / 255,
        ((color & 255) * value) / 255,
        1,
      );
    }
  }

  // Stacked offset polygons allow tapered branches, uneven crowns and ledges.
  loft(sides: number, rings: Ring[], color: number, roughness = 0.1, angle = 0): void {
    let lower: Point[] = [];
    for (const [y, rx, rz, x = 0, z = 0] of rings) {
      const upper: Point[] = [];
      for (let i = 0; i < sides; i++) {
        const t = (i * TAU) / sides + angle;
        const r = 1 + (this.random() - 0.5) * roughness;
        upper.push([x + Math.cos(t) * rx * r, y, z + Math.sin(t) * rz * r]);
      }
      if (!lower.length) {
        for (let i = 2; i < sides; i++) {
          this.triangle(upper[0], upper[i], upper[i - 1], color, 0.86);
        }
      }
      for (let i = 0; i < sides && lower.length; i++) {
        const next = (i + 1) % sides;
        const shade = 0.94 + this.random() * 0.1;
        this.triangle(lower[i], lower[next], upper[i], color, shade);
        if (rx) this.triangle(upper[i], lower[next], upper[next], color, shade);
      }
      lower = upper;
    }
    for (let i = 2; i < sides && rings[rings.length - 1][1]; i++) {
      this.triangle(lower[0], lower[i - 1], lower[i], color);
    }
  }

  crown(x: number, y: number, z: number, r: number, h: number, color: number, far = false): void {
    const rings: Ring[] = [
      [y - h * 0.84, r * 0.48, r * 0.42, x, z],
      [y - h * 0.18, r, r * 0.88, x, z],
    ];
    if (!far) rings.push([y + h * 0.54, r * 0.81, r * 0.76, x + r * 0.09, z]);
    rings.push([y + h, r * 0.36, r * 0.32, x - r * 0.08, z]);
    this.loft(far ? 5 : 7, rings, color, 0.32, this.random() * TAU);
  }

  // A folded, arched leaf with a raised midrib, visible from either side.
  leaf(angle: number, y: number, length: number, rise: number, width: number, color: number): void {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const p = (r: number, h: number, w: number): Point => [c * r - s * w, y + h, s * r + c * w];
    const root = p(0, 0, 0);
    const middle = p(length * 0.52, rise, 0);
    const tip = p(length, rise * 0.62, 0);
    for (const side of [-1, 1]) {
      const edge = p(length * 0.52, rise - width * 0.52, width * side);
      for (const [a, b] of [
        [root, middle],
        [middle, tip],
      ]) {
        this.triangle(a, b, edge, color);
        this.triangle(b, a, edge, color);
      }
    }
  }

  mesh(name: string, scene: Scene): Mesh {
    const data = new VertexData();
    data.positions = this.positions;
    data.colors = this.colors;
    data.indices = Array.from({ length: this.positions.length / 3 }, (_, i) => i);
    data.normals = [];
    VertexData.ComputeNormals(data.positions, data.indices, data.normals);
    // Light the upright blades from above on both sides so distant tufts
    // remain a soft accent when the camera turns towards the sun.
    if (name === "grass" || name === "flowers") {
      for (let i = 0; i < GRASS_BLADES * 2 * 9; i += 3) {
        data.normals[i + 1] = 0.72;
      }
    }
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    mesh.hasVertexAlpha = false;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  }
}

const bark = 0x955937;
const summer = [0x4c913f, 0x79ad3d, 0x427b3a, 0x669a3b];
const autumn = [0xe28b34, 0xffb538, 0xc36330, 0xf49e2b];

function broadleaf(m: Facets, far: boolean, gold: boolean): void {
  const colors = gold ? autumn : summer;
  m.loft(
    far ? 4 : 7,
    [
      [-4, 6.4, 6.2],
      [6, 4.6, 4.4],
      [21, 3.5, 3.4, 1, -1],
      [43, 2.1, 2, -4, 1],
    ],
    bark,
  );
  if (!far) {
    m.loft(
      5,
      [
        [17, 3.2, 3, 1],
        [26, 2.5, 2.4, 12, 1],
        [35, 1.5, 1.5, 17, 4],
      ],
      bark,
    );
    m.loft(
      5,
      [
        [23, 2.6, 2.5],
        [31, 2.1, 2, -12, -5],
        [40, 1.2, 1.2, -15, -7],
      ],
      bark,
    );
    m.loft(
      5,
      [
        [11, 2, 2],
        [17, 1.3, 1.3, -5, 3],
        [20, 0.7, 0.7, -6, 4],
      ],
      bark,
    );
  }
  if (gold) {
    m.crown(-14, 40, -6, 21, 10, colors[0], far);
    m.crown(16, 37, 2, 19, 10, colors[2], far);
    m.crown(3, 46, 4, 25, 11, colors[1], far);
    return;
  }
  m.crown(15, 36, 4, 15, 11, colors[2], far);
  m.crown(-15, 41, -6, 16, 13, colors[0], far);
  if (!far) m.crown(-6, 39, 11, 14, 11, colors[3]);
  m.crown(-4, 50, 1, 21, 16, colors[1], far);
}

function pine(m: Facets, far: boolean): void {
  m.loft(
    far ? 4 : 7,
    [
      [-4, 5, 5],
      [27, 3.2, 3.2],
      [52, 1.8, 1.8],
    ],
    bark,
  );
  for (const [h, r, color] of [
    [18, 21, 0x216351],
    [34, 17, 0x2f8060],
    [50, 13, 0x46996a],
  ]) {
    const rings: Ring[] = [[h, r, r * 0.92]];
    if (!far) rings.push([h + 10, r * 0.62, r * 0.65, 1, 0]);
    rings.push([h + 30, 0, 0, -1, 1]);
    m.loft(far ? 5 : 8, rings, color, 0.22, h * 0.2);
  }
}

function snag(m: Facets): void {
  const wood = 0x996a50;
  m.loft(
    6,
    [
      [-5, 6, 5],
      [6, 4, 4],
      [18, 3, 3, -3],
      [30, 2.3, 2.4, 1, 3],
      [44, 1.2, 1, -2, 5],
    ],
    wood,
  );
  m.loft(
    5,
    [
      [13, 2.6, 2, -2],
      [19, 1.9, 1.7, 8, -2],
      [30, 0.7, 0.7, 12, -3],
    ],
    wood,
  );
  m.loft(
    4,
    [
      [21, 1.3, 1.2, 9, -2],
      [25, 0.3, 0.3, 17, -1],
    ],
    wood,
  );
  m.loft(
    5,
    [
      [25, 2, 2, -1, 2],
      [32, 1.5, 1.3, -9, 1],
      [40, 0.5, 0.5, -11, -1],
    ],
    wood,
  );
  m.loft(
    5,
    [
      [30, 1.4, 1.4, 1, 3],
      [37, 0.5, 0.6, 6, 10],
    ],
    wood,
  );
}

function rosette(m: Facets, tree: boolean, far: boolean): void {
  const base = tree ? 23 : 0;
  const size = tree ? 1 : 0.46;
  if (tree) {
    m.loft(
      7,
      [
        [-3, 4.4, 4.4],
        [9, 3, 3, -1],
        [18, 3, 3],
        [25, 4.4, 4.2],
      ],
      0x9b6036,
      0.28,
    );
    if (!far) {
      for (const h of [9, 14, 19])
        m.loft(
          7,
          [
            [h, 3, 3],
            [h + 3, 4, 4],
          ],
          0xbc8142,
        );
    }
  }
  const count = far ? 6 : 9;
  for (let i = 0; i < count; i++) {
    const t = (i * TAU) / count;
    m.leaf(t, base, (i % 2 ? 23 : 20) * size, 7 * size, 5 * size, i % 2 ? 0x388245 : 0x4e9b41);
    if (!far && i % 2 === 0) m.leaf(t + 0.4, base, 14 * size, 15 * size, 4.2 * size, 0x91b632);
  }
}

function grass(m: Facets, flower: boolean): void {
  for (let i = 0; i < GRASS_BLADES; i++) {
    const t = i * 2.4;
    const x = Math.cos(t) * 3.3;
    const z = Math.sin(t) * 3.3;
    const a: Point = [x * 0.5 - z * 0.3, -0.6, z * 0.5 + x * 0.3];
    const b: Point = [x * 0.5 + z * 0.3, -0.6, z * 0.5 - x * 0.3];
    const c: Point = [x * 1.4, 2.1 + (i % 3) * 1.05, z * 1.4];
    const color = i % 2 === 0 ? 0xb9cf49 : 0x83b43f;
    m.triangle(a, b, c, color);
    m.triangle(b, a, c, color);
  }
  if (flower) {
    for (const [x, y, z] of [
      [-2, 4, -1],
      [2, 5, 1],
      [0, 6, -2],
    ]) {
      m.loft(
        3,
        [
          [0, 0.22, 0.22, x, z],
          [y, 0.14, 0.14, x, z],
        ],
        0x488339,
      );
      m.loft(
        6,
        [
          [y - 0.6, 0.4, 0.4, x, z],
          [y + 0.3, 1.45, 1.4, x, z],
        ],
        y === 5 ? 0xff9e36 : 0xffefab,
      );
      m.loft(
        5,
        [
          [y + 0.3, 0.63, 0.63, x, z],
          [y + 0.75, 0.41, 0.41, x, z],
        ],
        0xffaa1e,
      );
    }
  }
}

function stone(m: Facets, kind: string): void {
  const flat = kind === "slab" || kind === "roof";
  const pillar = kind === "crag" || kind === "ridge" || kind === "wall";
  const color = kind === "ridge" ? 0x786a71 : pillar ? 0x827476 : flat ? 0xb59b7d : 0x948881;
  const rings: Ring[] = [
    [-0.43, 0.88, 0.82],
    [0.13, 1, 1],
    [flat ? 0.76 : 0.61, 0.91, 0.86, 0.08, 0.05],
    [1, flat ? 0.72 : 0.5, flat ? 0.7 : 0.53, pillar ? 0.19 : -0.05, -0.01],
  ];
  m.loft(flat ? 9 : 7, rings, color, 0.25);
  if (kind === "crag" || kind === "boulder") {
    m.loft(
      6,
      [
        [-0.25, 0.5, 0.5, 0.8, 0.4],
        [0.2, 0.6, 0.52, 0.8, 0.4],
        [0.48, 0.32, 0.34, 0.85, 0.38],
      ],
      0xa19487,
      0.3,
    );
  }
  if (kind === "roof" || kind === "moss") {
    m.loft(
      flat ? 9 : 7,
      [
        [0.85, flat ? 0.85 : 0.7, flat ? 0.85 : 0.72],
        [1.02, flat ? 0.74 : 0.52, flat ? 0.77 : 0.53, -0.04],
        [1.05, 0.46, 0.43, -0.1],
      ],
      0x91a43b,
      0.14,
    );
  }
}

export const species = [
  "acacia",
  "gold",
  "pine",
  "snag",
  "cycad",
  "bush",
  "fern",
  "grass",
  "flowers",
  "boulder",
  "moss",
  "slab",
  "crag",
  "ridge",
  "wall",
  "roof",
  "gravel",
  "berry",
] as const;
export type Species = (typeof species)[number];

export function sceneryModel(scene: Scene, kind: Species, far = false): Mesh {
  const m = new Facets();
  switch (kind) {
    case "acacia":
    case "gold":
      broadleaf(m, far, kind === "gold");
      break;
    case "pine":
      pine(m, far);
      break;
    case "snag":
      snag(m);
      break;
    case "cycad":
    case "fern":
      rosette(m, kind === "cycad", far);
      break;
    case "grass":
    case "flowers":
      grass(m, kind === "flowers");
      break;
    case "berry":
    case "bush":
      if (kind === "berry")
        for (const [x, y, z] of [
          [4, 9, 2],
          [-5, 6, 4],
          [7, 8, -3],
          [0, 8, -4],
        ]) {
          m.loft(
            5,
            [
              [y - 1, 0.7, 0.7, x, z],
              [y + 0.7, 1.4, 1.4, x, z],
              [y + 1.6, 0.6, 0.6, x, z],
            ],
            0xff6742,
          );
        }
      m.crown(-5, 3, 0, 6, 5, 0x44803c);
      m.crown(4, 4, -1, 7, 6.5, 0x699c32);
      m.crown(1, 2, 4, 4.5, 3.5, 0x85ad37);
      break;
    case "gravel":
      m.loft(
        6,
        [
          [-1, 3, 2],
          [1.6, 2, 1.5, 0.4],
        ],
        0xc09568,
      );
      m.loft(
        5,
        [
          [-1, 1.5, 1.1, 4, 2],
          [1, 1, 0.9, 4, 2],
        ],
        0xb98958,
      );
      break;
    default:
      stone(m, kind);
  }
  return m.mesh(far ? kind + "-distant" : kind, scene);
}
