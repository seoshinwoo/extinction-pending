import { createRandom, smoothstep } from "../../MapLayout";
import { Facets } from "../../SceneryModels";

type Point = [number, number, number];
interface Root {
  angle: number;
  length: number;
  width: number;
  height: number;
}

const TAU = Math.PI * 2;
const bark = [0x93412c, 0xa64b32, 0x813929, 0x8d3a29];
const moss = [0x647330, 0x4c5c24, 0x788234];
const needles = [0x204830, 0x305b39, 0x25543c, 0x386637, 0x48733e];

export function rootsFor(variant: number): readonly Root[] {
  const random = createRandom(3341 + variant);
  // A broken-off southwestern root opens a trail between the elder's two main buttresses.
  const elderAngles = [0.45, 1.2, 1.92, 2.67, 3.46, 3.94, 4.4, 5.5];
  const count = [7, 6, 8, elderAngles.length][variant];
  return Array.from({ length: count }, (_, i) => ({
    angle: variant === 3 ? elderAngles[i] : (i + 0.5 + (random() - 0.5) * 0.34) * TAU / count,
    length: variant === 3 && i === 5 ? 103 : 123 + 52 * random() + (variant === 3 ? 20 : 0),
    width: 16 + 10 * random(),
    height: 47 + 38 * random() + (variant === 3 ? 16 : 0),
  }));
}

// Distance along the projecting part of the root: 0 at the bole, 1 at the buried tip.
export function rootSection(root: Root, t: number) {
  const r = 72 + (root.length - 72) * t;
  const bend = Math.sin(t * Math.PI) * Math.sin(root.angle * 3 + 5 * t) * 7;
  const c = Math.cos(root.angle), s = Math.sin(root.angle);
  return {
    x: c * r - s * bend,
    z: s * r + c * bend,
    width: root.width * (1 - 0.75 * t) * (1 - smoothstep(0.82, 1, t)),
    height: root.height * (1 - t) ** 3 + 10 * (1 - t) - 48 * smoothstep(0.82, 1, t),
  };
}

function buttress(model: Facets, root: Root, variant: number, distant: boolean): void {
  const random = createRandom(Math.floor(root.angle * 1000));
  const c = Math.cos(root.angle), s = Math.sin(root.angle);
  const shoulder = 0.51 + random() * 0.27;
  const sections = distant ? [0, 0.64, 1] : [0, 0.13, 0.31, 0.48, 0.69, 0.86, 1];
  const mossStart = random() * 0.68;
  const mossEnd = mossStart + 0.22 + 0.39 * random();
  let previous: Point[] = [];
  // Inside the bole the crest runs steeply up into a bark fold.
  const inner = { x: c * 49, z: s * 49, width: 0.7 * root.width, height: root.height * 2.1 };
  for (const t of [-1, ...sections]) {
    const { x, z, width, height } = t < 0 ? inner : rootSection(root, t);
    const p = (across: number, y: number): Point => [x - s * across * width, y, z + c * across * width];
    const ridge = p(0, height);
    const row = distant ? [p(-1, -65), ridge, p(1, -65)] : [
      p(-1, -86), p(-0.96, height * 0.21 - 5), p(-0.53, height * shoulder),
      p(-0.24, height * (0.82 + random() * 0.12)), ridge,
      p(0.43, height * (0.71 + random() * 0.18)), p(0.87, height * 0.28 - 3), p(1, -86),
    ];
    for (let i = 1; i < previous.length; i++) {
      if (t === 1) {
        model.triangle(previous[i - 1], ridge, previous[i], bark[variant], 0.48);
        continue;
      }
      const green = !distant && t > mossStart && t < mossEnd && i >= 3 && i <= 5;
      const shade = distant ? 0.85 : [0, 0.43, 0.68, 0.83, 1.2, 0.99, 0.72, 0.48][i];
      const color = green ? moss[(i + 1) % 3] : bark[variant];
      const edge = green && random() < 0.42 ? 0x55522c : color;
      model.triangle(previous[i - 1], row[i - 1], previous[i], edge, shade);
      model.triangle(previous[i], row[i - 1], row[i], color, shade * (0.8 + 0.37 * random()));
    }
    previous = row;
  }
}

// The same furrows continue across successive rings. Varying their depth,
// twist and split heights breaks up long vertical strips into plates.
function trunk(model: Facets, variant: number, distant: boolean): void {
  const random = createRandom(7490 + variant);
  const profile = distant
    ? [[-95, 87], [0, 78], [98, 60], [460, 49], [900, 33], [1240, 6]]
    : [[-95, 87], [-4, 78], [21, 71], [52, 65], [93, 60], [156, 57], [237, 55],
       [342, 52], [471, 49], [614, 45], [773, 40], [923, 31], [1096, 19], [1240, 6]];
  const count = distant ? 9 : 36;
  const ribs = Array.from({ length: count }, (_, j) => {
    const groove = !distant && j % 3 === 0;
    return {
      angle: TAU * (j + (random() - 0.5) * 0.46) / count,
      radius: (groove ? 0.91 : 0.995) + random() * 0.058,
      shade: (groove ? 0.6 : 0.84) + 0.27 * random(),
    };
  });
  let previous: Point[] = [];
  for (let i = 0; i < profile.length; i++) {
    const [level, radius] = profile[i];
    const offset = i === 0 ? 0 : 0.36 * (level - profile[i - 1][0]);
    const row = ribs.map(({ angle, radius: scale }): Point => {
      const theta = angle + 0.042 * Math.sin(i * 0.89 + angle * 2) + 0.034 * (random() - 0.5);
      const r = radius * (scale + (random() - 0.5) * 0.065);
      const y = level + offset * (random() - 0.5);
      return [Math.cos(theta) * r, y, Math.sin(theta) * r];
    });
    for (let j = 0; j < previous.length; j++) {
      const next = (j + 1) % count;
      const value = ribs[j].shade * (0.75 + 0.25 * smoothstep(0, 80, level));
      const shade = value * (0.9 + random() * 0.24);
      const color = bark[variant];
      if (!distant && i <= 8 && j % 3 === 0) {
        // A narrow crack splinters off the main furrow, dying out before the next ring.
        const a = previous[j], b = previous[next], top = row[j];
        const width = 0.1 + 0.3 * random();
        const split: Point = [
          a[0] + width * (b[0] - a[0]), a[1] + width * (b[1] - a[1]), a[2] + width * (b[2] - a[2]),
        ];
        model.triangle(a, split, top, 0x52291f, shade);
        model.triangle(split, b, top, color, shade);
        model.triangle(b, row[next], top, color, value);
      } else if (random() < 0.5) {
        model.triangle(previous[j], previous[next], row[next], color, value);
        model.triangle(previous[j], row[next], row[j], color, shade);
      } else {
        model.triangle(previous[j], previous[next], row[j], color, shade);
        model.triangle(previous[next], row[next], row[j], color, value);
      }
    }
    previous = row;
  }
}

function snag(model: Facets, angle: number, y: number, length: number): void {
  const c = Math.cos(angle), s = Math.sin(angle);
  const ring = (r: number, h: number, radius: number): Point[] => Array.from({ length: 5 }, (_, i) => {
    const t = TAU * i / 5;
    const w = radius * Math.sin(t);
    return [r * c - w * s, h + radius * Math.cos(t), r * s + w * c];
  });
  const base = ring(38, y, 17);
  const bend = ring(61, y + 12, 9);
  const tip = ring(length, y + 17 + (length - 61) * 0.19, 4);
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    model.triangle(base[i], bend[i], base[j], 0x753b2b);
    model.triangle(base[j], bend[i], bend[j], 0x8e4129);
    model.triangle(bend[i], tip[i], bend[j], 0x683023);
    model.triangle(bend[j], tip[i], tip[j], 0x833521);
  }
  for (let i = 2; i < 5; i++) model.triangle(tip[0], tip[i], tip[i - 1], 0xd29057);
}

// Each bough is a closed spray of needles, with a dark lower keel
// and alternating drooping tips. Leave gaps between the lower whorls.
function crown(model: Facets, variant: number, distant: boolean): void {
  const random = createRandom(81356 + variant);
  const tiers = [[486, 154], [591, 196], [702, 184], [823, 168], [946, 141], [1052, 111], [1164, 77]];
  for (const [y, span] of tiers) {
    const start = TAU * random();
    const count = distant ? (y < 800 ? 4 : 5) : 7;
    for (let i = 0; i < count; i++) {
      const angle = start + TAU * (i + (random() - 0.5) * 0.28) / count;
      const c = Math.cos(angle), s = Math.sin(angle);
      const radius = span * (0.74 + 0.36 * random());
      const h = y + 95 * (random() - 0.5);
      const p = (t: number, w: number, dy: number): Point =>
        [radius * (c * t - s * w), h + dy, radius * (s * t + c * w)];
      const color = needles[Math.floor(random() * needles.length)];
      const join = p(0, 0, 40);
      const end = p(1, 0, -35);
      const peak = p(0.25, 0, 46 + 32 * random());
      if (distant) {
        const left = p(0.48, -0.6, -10), right = p(0.48, 0.6, -10);
        model.triangle(join, end, left, color, 0.68);
        model.triangle(join, right, end, color, 0.78);
        model.triangle(peak, join, left, color, 0.87);
        model.triangle(peak, right, join, color, 0.97);
        model.triangle(peak, left, end, color);
        model.triangle(peak, end, right, color, 0.9);
        continue;
      }
      const keel = p(0.52, 0, -31);
      const edge = [
        join, p(0.53, -0.37, -12), p(0.49, -0.2, 4), p(0.86, -0.24, -29),
        p(0.73, -0.08, -9), end, p(0.67, 0.09, 2), p(0.8, 0.25, -26),
        p(0.49, 0.22, 4), p(0.57, 0.36, -10),
      ];
      for (let j = 0; j < edge.length; j++) {
        const next = edge[(j + 1) % edge.length];
        model.triangle(peak, edge[j], next, color, 0.91 + random() * 0.25);
        model.triangle(keel, next, edge[j], color, 0.58 + random() * 0.21);
      }
    }
  }
  model.loft(6, [[1168, 14, 15], [1204, 43, 39], [1310, 0, 0, 9, -4]], 0x38633c, 0.42);
  if (!distant) {
    for (let i = 0; i < 5; i++) {
      const angle = 2.4 * i + variant;
      const y = 1190 + 14 * i;
      const reach = 53 - 7 * i;
      model.loft(5, [[y, 16, 17, Math.cos(angle) * reach, Math.sin(angle) * reach],
        [y + 20, 29, 23, Math.cos(angle) * reach * 0.5, Math.sin(angle) * reach * 0.5],
        [y + 62, 0, 0, 5, -4]], needles[i], 0.51);
    }
  }
}

export function redwoodModel(variant: number, distant: boolean): Facets {
  const model = new Facets();
  trunk(model, variant, distant);
  for (const root of rootsFor(variant)) buttress(model, root, variant, distant);
  if (!distant) {
    for (let j = 0; j < 4; j++) {
      snag(model, variant + 2.4 * j, 194 + j * 75 + variant * 11, 85 + 24 * Math.sin(j * 4 + variant + 1));
    }
  }
  crown(model, variant, distant);
  return model;
}
