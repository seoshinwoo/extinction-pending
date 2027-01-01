import { createRandom } from "../../MapLayout";
import { Facets } from "../../SceneryModels";

export type UnderstoryKind = "fern" | "stone" | "fir" | "twigs" | "stump";
type Point = [number, number, number];
const TAU = 2 * Math.PI;

// Local coordinates along and across a frond or bough.
function radial(angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return (r: number, y: number, w = 0): Point => [c * r - s * w, y, s * r + c * w];
}

function fern(m: Facets): void {
  // Each arch has a continuous pale midrib and seven pairs of folded pinnae.
  const greens = [0x708d23, 0x8daa2c, 0x609027, 0x97b82b, 0x82a519, 0xa3bf24, 0xbacf27];
  for (let i = 0; i < greens.length; i++) {
    const p = radial(2.4 * i);
    const length = 17 - i * 1.22;
    const point = (t: number, w: number, drop = 0) =>
      p(length * t * (0.4 + 0.6 * t), -1.25 + (30 + i) * t - (26 - i) * t * t - drop, w);
    const surface = (a: Point, b: Point, c: Point, color: number, shade: number) => {
      m.triangle(a, b, c, color, shade);
      m.triangle(a, c, b, color, shade * 0.8);
    };
    const stem = 0xccdb55;
    let left = point(0, -0.21), right = point(0, 0.21);
    for (let j = 0; j <= 7; j++) {
      const t = 0.24 + j * 0.095;
      const half = 0.14 - 0.07 * t;
      const a = point(t, -half), b = point(t, half);
      surface(left, a, right, stem, 0.83);
      surface(right, a, b, stem, 1);
      if (j > 0) {
        const width = (4.1 - i * 0.19) * Math.sin(Math.PI * (t - 0.05));
        for (const side of [-1, 1]) {
          const tip = point(t + 0.072, side * width, width * 0.38);
          const fold = point(t - 0.026, side * width * 0.63, width * 0.12);
          const shade = 0.7 + 0.41 * t + side * 0.035;
          if (side > 0) {
            surface(right, b, fold, greens[i], shade);
            surface(fold, b, tip, greens[i], shade * 1.11);
          } else {
            surface(a, left, fold, greens[i], shade);
            surface(a, fold, tip, greens[i], shade * 1.11);
          }
        }
      }
      left = a;
      right = b;
    }
    surface(left, point(1, 0), right, greens[i], 1.17);
  }
}

function stone(m: Facets): void {
  const random = createRandom(5381);
  const base: Point[] = [], rim: Point[] = [], cap: Point[] = [];
  const peak: Point = [-3, 13.2, 1];
  for (let i = 0; i < 9; i++) {
    const p = radial(TAU * i / 9);
    const r = 13.2 + 3 * random();
    // Extend the buried part into the bank even on the steep side of the ridge.
    base.push(p(r - 1, -20));
    rim.push(p(r, 3 + 4 * random()));
    cap.push(p(r * (0.58 + 0.22 * random()), 9 + 3 * random(), 1));
  }
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    const drape = i === 1 || i === 4 || i === 5;
    const stone = i % 3 ? 0x606470 : 0x514d52;
    m.triangle(base[i], base[j], rim[i], 0x44404a);
    m.triangle(rim[i], base[j], rim[j], stone, 0.86);
    m.triangle(rim[i], rim[j], cap[i], drape ? 0x586427 : stone, 0.96);
    m.triangle(cap[i], rim[j], cap[j], drape ? 0x798526 : 0x777982);
    m.triangle(cap[i], cap[j], peak, i === 7 || i === 8 ? 0x808086 : 0x939e29, 0.87 + random() * 0.26);
  }
}

function fir(m: Facets): void {
  const random = createRandom(918);
  m.loft(6, [[-12, 4.4, 4], [12, 2.8, 2.9], [90, 1.2, 1.2], [118, 0, 0]], 0x754637);
  // Stagger the whorls to leave small windows between successive boughs.
  const greens = [0x244b40, 0x285944, 0x355d38, 0x356843, 0x397144, 0x4a7940, 0x5d853c];
  for (let i = 0; i < greens.length; i++) {
    const count = i < 4 ? 6 : i < 6 ? 5 : 4;
    const height = 38 + i * 12.3;
    const radius = 26 - i * 3.15;
    for (let j = 0; j < count; j++) {
      const p = radial(i * 2.4 + TAU * (j + 0.12 * random()) / count);
      const r = radius * (0.81 + 0.19 * random());
      const h = height + 3 * random();
      const fall = 9 + 0.5 * r;
      const root = p(0, h);
      const ridge = p(0.42 * r, h - 0.32 * fall);
      const tip = p(r, h - fall, r * (random() - 0.5) * 0.2);
      const underside = p(0, h - 14);
      const shade = 0.86 + 0.22 * random();
      for (const side of [-1, 1]) {
        const w = side * r * (0.43 + random() * 0.12);
        const edge = [
          root, p(r * 0.62, h - fall * 0.86, w), p(r * 0.57, h - fall * 0.63, w * 0.63),
          p(r * 0.92, h - fall * 1.11, w * 0.57), p(r * 0.76, h - fall * 0.78, w * 0.26), tip,
        ];
        if (side > 0) edge.reverse();
        for (let k = 1; k < edge.length; k++) {
          m.triangle(ridge, edge[k - 1], edge[k], greens[i], shade * (k % 2 ? 1.14 : 0.92));
        }
        const outer = edge[side > 0 ? 4 : 1];
        m.triangle(underside, side > 0 ? outer : tip, side > 0 ? tip : outer, 0x203f35, shade);
        m.triangle(underside, side > 0 ? root : outer, side > 0 ? outer : root, 0x31533c);
      }
    }
  }
  m.loft(5, [[94, 3.5, 3.5], [103, 5, 5], [114, 3, 3], [122, 0, 0, 0.8]], 0x558142, 0.32);
}

function twigs(m: Facets): void {
  function stick(a: Point, b: Point, width: number, color: number): void {
    const angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
    const end = ([x, y, z]: Point, r: number): Point[] => [
      [x, y + r, z],
      [x - r * Math.sin(angle), y - r * 0.67, z + r * Math.cos(angle)],
      [x + r * Math.sin(angle), y - r * 0.67, z - r * Math.cos(angle)],
    ];
    const from = end(a, width), to = end(b, width * 0.72);
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      m.triangle(from[i], to[i], from[j], color, i === 2 ? 0.78 : 1);
      m.triangle(from[j], to[i], to[j], color);
    }
    m.triangle(from[0], from[1], from[2], 0xe49a55);
    m.triangle(to[2], to[1], to[0], 0xcc854d);
  }
  stick([-12, 0.1, -4], [-1, 0.54, 1], 0.83, 0x643927);
  stick([-1.5, 0.54, 1], [12, 0.14, 3], 0.63, 0x865139);
  stick([-1, 0.45, 1], [6, 1.18, 8], 0.41, 0x8d5533);
  stick([6, 0.38, 2.1], [10, 1, -0.75], 0.28, 0xaa7042);
  stick([-7, 0.16, 10], [-3, 0.35, 4], 0.41, 0xab714a);
  stick([0, 0.1, -6], [7, 0.34, -10], 0.36, 0x70402c);
}

function stump(m: Facets): void {
  const random = createRandom(761);
  const sides = 18;
  const bark = [0x74391f, 0x8b462a, 0x602e22, 0xa45931, 0x783624];
  const rings = [0xa75c31, 0xe49752, 0xbe6f38, 0xd8924c, 0xbc6633, 0xd28645];
  const sections: Point[][] = [];
  for (let i = 0; i < sides; i++) {
    const p = radial(TAU * i / sides);
    const y = 28 + 3 * Math.cos(TAU * i / sides);
    const r = 16 + 2.6 * random();
    const rim = y + random() * (i % 2 ? 9 : 2);
    sections.push([
      p(r + (i % 2 ? 5 : 1.2), -10), p(r + (i % 2 ? 3 : 0.6), 7 + 7 * random()),
      p(r, rim), p(r - 2, rim - 0.7), p(13, y), p(10.5, y - 0.4),
      p(9.7, y - 0.64), p(6.2, y - 1), p(5.4, y - 1.3), p(2.4, y - 1.52),
    ]);
  }
  for (let i = 0; i < sides; i++) {
    const a = sections[i], b = sections[(i + 1) % sides];
    const shade = 0.88 + random() * 0.2;
    const wood = bark[i % bark.length];
    const moss = i < 4 || i === 8 || i === 13;
    for (let j = 0; j < a.length - 1; j++) {
      const color = j < 3 ? wood : rings[j - 3];
      const coat = j === 0 && moss;
      m.triangle(a[j], b[j], a[j + 1], coat ? 0x738329 : color, shade);
      m.triangle(a[j + 1], b[j], b[j + 1], coat && i % 3 ? 0x97a135 : color, shade * 1.05);
    }
    m.triangle(a[9], b[9], [0, 26.2, 0], 0x8d4c2e);
  }
}

export function understoryModel(kind: UnderstoryKind): Facets {
  const model = new Facets();
  const builders = { fern, stone, fir, twigs, stump };
  builders[kind](model);
  return model;
}
