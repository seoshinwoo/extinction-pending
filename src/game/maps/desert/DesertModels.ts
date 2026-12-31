import { Facets } from "../../SceneryModels";

type Point = [number, number, number];
const TAU = Math.PI * 2;

function palm(model: Facets): void {
  const lean = (t: number) => 21 * t * t;
  for (let i = 0; i < 12; i++) {
    const r = 7.6 - i * 0.23;
    const y = i * 8;
    model.loft(8, [
      [y - (i ? 1 : 7), r, r, lean(i / 12)],
      [y + 6, r + 0.9, r + 0.9, lean((i + 0.8) / 12)],
      [y + 8, r - 0.4, r - 0.4, lean((i + 1) / 12)],
    ], i % 3 ? 0x9c5526 : 0xbe7535, 0.07);
  }
  for (let i = 0; i < 5; i++) {
    model.crown(21 + 6 * Math.cos(i * 1.26), 92 - i % 3 * 2, 6 * Math.sin(i * 1.26), 4.8, 6, 0x7a3614);
  }
  // Split each arched frond at its outside edge, keeping the midrib continuous.
  const greens = [0x358f37, 0x75ad22, 0x4a992a, 0x94c624];
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.4;
    const c = Math.cos(angle), s = Math.sin(angle);
    const length = i < 8 ? 65 + 7 * Math.sin(i) : 42 + 5 * Math.cos(i);
    const lift = i < 8 ? 17 : 31;
    const point = (t: number, edge: number): Point => {
      const w = edge * Math.sin(t * Math.PI) ** 0.65 * 12;
      const y = 96 + lift * 3.5 * t - (i < 8 ? 83 : 100) * t * t - 0.51 * Math.abs(w);
      return [21 + c * length * t - s * w, y, s * length * t + c * w];
    };
    for (const side of [-1, 1]) {
      const color = greens[i % 4];
      for (let j = 0; j < 6; j++) {
        const a = point(j / 6, 0), b = point((j + 1) / 6, 0);
        const base = point(j / 6, side * 0.52), tip = point((j + 1) / 6, side * 0.52);
        const edge = point((j + 0.96) / 6, side);
        for (const [p, q, r] of [[a, b, tip], [a, tip, base], [base, tip, edge]]) {
          model.triangle(p, q, r, color, side < 0 ? 1 : 1.12);
          model.triangle(q, p, r, color, side < 0 ? 1 : 1.12);
        }
      }
    }
  }
}

function cactus(model: Facets, far: boolean): void {
  const green = 0x5baa4b;
  const sides = far ? 5 : 10;
  model.loft(sides, [[-6, 6, 6], [6, 7, 7], [57, 6.7, 6.7], [63, 5, 5], [65, 2, 2]], green, 0.03);
  for (const side of [-1, 1]) {
    const y = side < 0 ? 19 : 29;
    const x = side * 17;
    model.loft(sides, [
      [y - 5, 5, 4, side * 6], [y, 10, 5, side * 11], [y + 6, 9, 5, side * 13],
      [y + 11, 5, 5, x], [y + 22, 5, 5, x], [y + 26, 3, 3, x], [y + 27, 0, 0, x],
    ], side < 0 ? 0x72b94c : green, 0.02);
  }
  if (far) return;
  for (let i = 0; i < 10; i++) {
    const a = TAU * i / 10;
    const x = Math.cos(a) * 6.7, z = Math.sin(a) * 6.7;
    model.loft(4, [[1, 0.6, 0.6, x, z], [57, 0.55, 0.55, x, z]], 0x8eb547, 0);
    for (let j = 0; j < 7; j++) {
      const y = 5 + j * 8 + i % 2 * 2;
      model.triangle([x, y, z], [x * 1.29, y + 2.3, z * 1.29], [x, y + 1.5, z], 0xffdc92);
    }
  }
  for (const [x, y] of [[-17, 45], [1, 64]]) {
    for (let i = 0; i < 5; i++) {
      const a = TAU * i / 5;
      model.loft(4, [[y - 1, 1.3, 1.3, x], [y + 4, 2, 2, x + 3 * Math.cos(a), 3 * Math.sin(a)]],
        i % 2 ? 0xe32449 : 0xff5161);
    }
    model.crown(x, y + 4, 0, 1.9, 2.3, 0xffbb17);
  }
}

export const RIB_SPACING = 21;
export const RIB_COUNT = 8;
export function ribSize(i: number): number {
  return 0.57 + 0.48 * Math.sin((i + 0.5) * Math.PI / RIB_COUNT);
}

function skeleton(model: Facets): void {
  const bone = 0xffefce;
  for (let i = 0; i < RIB_COUNT; i++) {
    const scale = ribSize(i);
    const x = (i - 3.5) * RIB_SPACING;
    model.loft(7, [[-9, 12, 9, x], [7, 13, 11, x], [11, 9, 7, x], [18, 4, 3, x + 3]], 0xe9c692);
    for (const side of [-1, 1]) {
      if (i === 6 && side === -1) continue;
      const z = side * scale;
      model.loft(7, [
        [-18, 8, 8, x, 34 * z], [17 * scale, 6, 8, x, 46 * z],
        [40 * scale, 5, 6, x + 2, 48 * z], [59 * scale, 4.6, 5, x + 5, 42 * z],
        [73 * scale, 3, 4, x + 9, 30 * z], [81 * scale, 1.4, 2, x + 14, 19 * z],
        [84 * scale, 0, 0, x + 17, 11 * z],
      ], bone, 0.08);
      model.loft(6, [[-5, 6, 19 * scale, x, 18 * z], [5, 4, 17 * scale, x, 18 * z]], 0xf4d59f);
    }
  }

  // Broad cranium, tapering snout, eye sockets and exposed teeth at the sand line.
  model.loft(9, [[-8, 28, 23, 117], [18, 30, 27, 115], [37, 24, 22, 110], [43, 13, 15, 108]], bone);
  model.loft(8, [[4, 26, 15, 142], [19, 27, 16, 142], [28, 21, 11, 137]], bone);
  for (const side of [-1, 1]) {
    model.loft(8, [[14, 5, 2, 119, side * 24], [25, 12, 5, 117, side * 23],
      [35, 7, 3, 116, side * 21]], 0x553a2c);
    model.crown(154, 19, 12 * side, 4.5, 4, 0x815335);
    for (let i = 0; i < 5; i++) {
      model.loft(4, [[-4, 0.3, 0.3, 132 + i * 7, 12 * side], [7, 3, 3, 132 + i * 7, 12 * side]], bone);
    }
  }
}

export function desertModel(kind: DesertKind, far = false): Facets {
  const model = new Facets();
  switch (kind) {
    case "palm":
      palm(model);
      break;
    case "saguaro":
      cactus(model, far);
      break;
    case "skeleton":
      skeleton(model);
      break;
    case "sandstone":
      model.loft(7, [[-11, 21, 18], [6, 23, 18], [14, 19, 15, -1]], 0xc66939, 0.32);
      model.loft(7, [[11, 21, 16, -1], [18, 18, 15], [21, 12, 9, 1]], 0xea9757, 0.29);
      break;
    case "agave":
    case "reed":
      for (let i = 0; i < 12; i++) {
        const color = kind === "agave" ? [0x46835c, 0x7ca84b, 0x93b347] : [0x4d982f, 0x84b72b, 0xbac938];
        model.leaf(i * 2.4, -2, 7 + i, 20 - i, 3.3, color[i % 3]);
      }
      break;
    case "tuft":
      for (let i = 0; i < 7; i++) model.leaf(i * 2.4, -1, 4 + i, 10 - i, 1.4, i % 2 ? 0xc58033 : 0xeaae3e);
      break;
    case "stones":
      model.loft(5, [[-2, 4, 3], [2, 4, 3], [3, 2, 1]], 0xbf693d);
      model.loft(5, [[-2, 2, 2, 6, -3], [1, 2, 2, 6, -3]], 0xf3b15f);
      break;
  }
  return model;
}

export const shapes = {
  palm: { radius: 24, height: 132, collision: 7 },
  saguaro: { radius: 18, height: 67, collision: 7 },
  skeleton: { radius: 95, height: 88, collision: 11 },
  sandstone: { radius: 22, height: 21, collision: 18 },
  agave: { radius: 0, height: 18, collision: 0 },
  reed: { radius: 0, height: 18, collision: 0 },
  tuft: { radius: 0, height: 9, collision: 0 },
  stones: { radius: 0, height: 3, collision: 0 },
};
export type DesertKind = keyof typeof shapes;
