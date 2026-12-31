import { Facets } from "../../SceneryModels";

type Point = [number, number, number];
const TAU = Math.PI * 2;

// Trunk radius at dinosaur height, separate from the spread of the crown.
export const plants = {
  kapok: { radius: 15, height: 216 },
  palm: { radius: 7, height: 156 },
  boulder: { radius: 23, height: 33 },
  banana: { radius: 0, height: 40 },
  fern: { radius: 0, height: 13 },
  heliconia: { radius: 0, height: 18 },
  grass: { radius: 0, height: 6 },
};
export type Plant = keyof typeof plants;

function creeper(m: Facets, x: number, y: number, z: number, length: number): void {
  const w = Math.min(1.2, length / 24);
  m.loft(3, [
    [y - length, 0.3, 0.3, x, z], [y - length * 0.44, w, w, x + 2, z], [y, w, w, x, z],
  ], 0x548035);
  for (let i = 0; i < 7; i++) {
    const angle = i * 2.4 + x;
    const c = Math.cos(angle), s = Math.sin(angle);
    const h = y - length * (0.14 + i * 0.135);
    const shade = i % 2 ? 0x8fbe3e : 0x477f32;
    const a: Point = [x + 1, h, z];
    const b: Point = [x + 1 + 4 * c, h - 2, z + 4 * s];
    const tip: Point = [x + 1 + 4 * c, h - 8, z + 4 * s];
    for (const side of [-2, 2]) {
      const edge: Point = [b[0] - s * side, h - 3, b[2] + c * side];
      m.triangle(a, b, edge, shade);
      m.triangle(b, tip, edge, shade);
    }
  }
}

function kapok(m: Facets, distant: boolean): void {
  const bark = 0x784937;
  m.loft(distant ? 5 : 9, [
    [-17, 21, 21], [28, 13, 13], [105, 10, 11, -5, 4], [182, 6, 6, 4, 0],
  ], bark, 0.19);

  if (!distant) {
    // Narrow buttresses flare out of the trunk, with moss along their spines.
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6;
      const p = (r: number, h: number, w: number): Point =>
        [r * Math.cos(a) - w * Math.sin(a), h, r * Math.sin(a) + w * Math.cos(a)];
      const r = 31 + 7 * Math.cos(a * 3);
      const peak = p(10, 38 + 16 * Math.cos(a), 0);
      const bend = p(21, 15, 0);
      const foot = p(r, -6, 0);
      for (const side of [-1, 1]) {
        const edge = p(19, 11, 3 * side);
        const base = p(10, -8, 9 * side);
        m.triangle(peak, bend, edge, 0x688337);
        m.triangle(edge, bend, foot, 0x53772b);
        m.triangle(peak, edge, base, bark);
        m.triangle(base, edge, foot, 0x5e4234);
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = 1.6 * i;
    const x = 43 * Math.cos(a), z = 42 * Math.sin(a);
    const h = 147 + (i * 19) % 34;
    m.loft(distant ? 3 : 6, [[h - 60, 7, 7, -3], [h - 28, 6, 6, x * 0.78, z * 0.78],
      [h, 4, 4, x, z]], bark);
    m.crown(x, h, z, 48, 25, i % 2 ? 0x24704a : 0x21745b, distant);
    if (!distant) {
      m.crown(x + 10, h + 13, z - 12, 34, 19, i % 2 ? 0x438e3b : 0x348d47);
      creeper(m, x, h - 2, z, 65 + i * 14);
      creeper(m, x + 9, h - 3, z - 7, 31 + i * 19);
    }
  }
  m.crown(1, 185, 4, 62, 31, 0x579b39, distant);
  if (!distant) m.crown(-21, 200, -9, 34, 18, 0x75ad3f);
}

// A folded blade follows a parabolic midrib. Break the edge into lobes that
// curl down away from the light, leaving a solid strip along the midrib.
function frond(m: Facets, x: number, y: number, angle: number, length: number,
  width: number, rise: number, bend: number, green: number, lobes: number): void {
  const c = Math.cos(angle), s = Math.sin(angle);
  const p = (t: number, side: number): Point => {
    const w = side * width * Math.sin(Math.PI * t) ** 0.65;
    const h = y + rise * t - bend * t * t - 0.52 * Math.abs(w);
    return [x + c * length * t - s * w, h, s * length * t + c * w];
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < lobes; i++) {
      const t = i / lobes, u = (i + 1) / lobes;
      const a = p(t, 0), b = p(u, 0);
      const left = p(t, side * 0.46), right = p(u, side * 0.46);
      const tip = p((i + 0.84) / lobes, side);
      const shade = (side > 0 ? 1 : 0.93) * (0.76 + t * 0.36);
      if (i > 0) m.triangle(a, left, b, green, shade);
      if (i + 1 < lobes) m.triangle(left, right, b, green, shade);
      m.triangle(left, right, tip, green, shade * 1.1);
    }
  }
}

function palm(m: Facets, distant: boolean): void {
  const brown = 0x956443;
  const lean = (t: number) => 32 * t * t;
  if (distant) {
    m.loft(4, [[-8, 8, 8], [65, 6, 6, 8], [130, 4, 4, 32]], brown);
  } else {
    for (let i = 0; i < 10; i++) {
      const r = 7.8 - 0.34 * i;
      m.loft(7, [
        [i * 13 - (i ? 0.6 : 9), r, r, lean(i / 10)],
        [i * 13 + 10, r + 0.6, r + 0.6, lean((i + 0.77) / 10)],
        [i * 13 + 13, r - 0.8, r - 0.8, lean((i + 1) / 10)],
      ], i < 2 ? 0x656034 : i % 3 ? brown : 0x80543c);
    }
    for (let i = 0; i < 5; i++) {
      m.crown(32 + Math.cos(i * 1.26) * 7, 124 - i % 3, Math.sin(i * 1.26) * 7, 4, 7, 0xb16d29, true);
    }
  }
  const greens = [0x208550, 0x4a9c36, 0x319845, 0x84bd3c];
  for (let i = 0; i < 13; i++) {
    const outer = i < 8;
    frond(m, 32, 130, i * 2.4, (outer ? 79 : 52) + 6 * Math.sin(i), outer ? 17 : 14,
      outer ? 70 : 98, outer ? 109 : 94, greens[i % 4], distant ? 2 : 7);
  }
}

function boulder(m: Facets, distant: boolean): void {
  // Build rock and moss from the same rim. The overhang follows each face
  // instead of floating above its cracks or intersecting a second boulder.
  const point = (i: number, r: number, h: number): Point => {
    const a = i * TAU / 8;
    const d = r * (1 + 0.11 * Math.sin(3 * a));
    return [Math.cos(a) * d - h * 0.14, h, Math.sin(a) * d * 0.9];
  };
  const base = (i: number) => point(i, 25, -15);
  const rim = (i: number) => point(i, 23, 21 + 6 * Math.sin(i * TAU * 3 / 8));
  const top = (i: number) => point(i, 15, 31 + 2 * Math.cos(i * TAU / 8));
  for (let i = 0; i < 8; i++) {
    const n = i + 1;
    m.triangle(base(i), base(n), rim(i), 0x556464);
    m.triangle(rim(i), base(n), rim(n), 0x647175);
    m.triangle(rim(i), rim(n), top(n), 0x638737);
    m.triangle(rim(i), top(n), top(i), 0x749e31);
    m.triangle(top(i), top(n), [-4, 34, 0], 0x91b83b);
    if (!distant && i % 3 === 0) {
      const [x, y, z] = rim(i);
      creeper(m, x, y + 1, z, y * 0.81);
      m.crown(x * 0.87, y, z * 0.87, 7, 5, 0x649136, true);
    }
  }
  if (!distant) {
    for (let i = 0; i < 8; i++) m.leaf(i * 2.4, 32, 8 + i, 13 - i, 3.1, i % 2 ? 0x2d8647 : 0x7eb331);
  }
}

export function plantModel(kind: Plant, distant = false): Facets {
  const m = new Facets();
  switch (kind) {
    case "kapok": kapok(m, distant); break;
    case "palm": palm(m, distant); break;
    case "boulder": boulder(m, distant); break;
    case "banana":
      for (let i = 0; i < 8; i++) {
        frond(m, 0, -2, i * 2.4, 45 - i * 4, 9, 78 + i, 66 - i * 4,
          [0x25804f, 0x3da032, 0x50a642, 0x8abb30][i % 4], 4);
      }
      break;
    case "fern":
      for (let i = 0; i < 7; i++) {
        frond(m, 0, -1, i * 2.4, 22 - i, 4, 32 + i, 27 - i, i % 2 ? 0x69b735 : 0x329958, 5);
      }
      break;
    case "heliconia":
      for (let i = 0; i < 8; i++) m.leaf(i * 2.4, -1, 15 - i, 5 + i, 3, i % 2 ? 0x2b8a49 : 0x66ac37);
      m.loft(4, [[-1, 0.7, 0.7], [17, 0.5, 0.5]], 0x769c33);
      for (let i = 0; i < 5; i++) {
        const h = 9 + 1.7 * i;
        const x = (i % 2 ? 1 : -1) * (6 - i);
        m.loft(4, [[h, 0.8, 0.8], [h + 2, 2.5, 1.8, x * 0.5], [h + 5, 0, 0, x]],
          i % 2 ? 0xff5135 : 0xff2740);
        m.loft(3, [[h + 3, 1.1, 1.1, x * 0.6], [h + 6, 0, 0, x]], 0xffb122);
      }
      break;
    case "grass":
      for (let i = 0; i < 9; i++) {
        const x = Math.cos(i * 2.4), z = Math.sin(i * 2.4);
        m.triangle([x - z, -1, z + x], [x + z, -1, z - x], [x * 5, 3 + i % 5, z * 5],
          i % 2 ? 0x74b83b : 0x539736);
      }
      break;
  }
  return m;
}
