import { createRandom } from "../../MapLayout";
import { Facets } from "../../SceneryModels";

type Point = [number, number, number];
const TAU = 2 * Math.PI;
const COAL = 0x292528;
const CHAR = 0x201d1f;
const BARK = 0x3a3030;

export const shapes = {
  snag: { radius: 14, height: 150, collision: 9 },
  fork: { radius: 18, height: 122, collision: 12 },
  stump: { radius: 16, height: 39, collision: 13 },
  log: { radius: 74, height: 46, collision: 15 },
  basalt: { radius: 25, height: 31, collision: 21 },
};
export type Kind = keyof typeof shapes;

// The same torn cross-section faces up on the stumps and towards -Z on
// fallen trees. Shards at the end expose a recessed, smouldering interior.
function splitWood(m: Facets, length: number, radius: number, fallen = false): void {
  const random = createRandom(709);
  const sides = fallen ? 14 : 10;
  const point = (i: number, h: number, r: number): Point => {
    const angle = i * TAU / sides;
    const x = Math.cos(angle) * r, z = Math.sin(angle) * r;
    return fallen ? [x, 11 + z, 68 - h] : [x, h, z];
  };
  const base: Point[] = [], middle: Point[] = [], tip: Point[] = [], inside: Point[] = [];
  for (let i = 0; i < sides; i++) {
    const reach = length + radius * (random() - 0.58 + (i % 2 ? -0.28 : 0.38));
    const girth = radius * (0.9 + 0.2 * random());
    base.push(point(i, -10, girth * 1.39));
    middle.push(point(i, length * 0.43, girth));
    tip.push(point(i, reach, girth * 0.95));
    inside.push(point(i, reach - 1.5, girth * 0.76));
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const ash = fallen && i >= 2 && i <= 4;
    const color = ash ? 0x777377 : [COAL, CHAR, BARK, COAL][i % 4];
    m.triangle(base[i], base[j], middle[i], color, 0.83);
    m.triangle(middle[i], base[j], middle[j], color);
    m.triangle(middle[i], middle[j], tip[i], color, 1.13);
    m.triangle(tip[i], middle[j], tip[j], color);
    m.triangle(tip[i], tip[j], inside[i], 0x856453);
    m.triangle(inside[i], tip[j], inside[j], 0x533f36);
    const hollow = point(i, length - radius * 1.37, 0);
    m.triangle(inside[i], inside[j], hollow, i % 5 ? 0x481e13 : 0xff4208, i % 5 ? 1 : 2.5);
    if (fallen && (i === 0 || i === 4 || i === 6)) {
      // Small fissures in the bark expose the coals beneath.
      const onBark = (t: number, s: number): Point => {
        const edge = middle[i], end = tip[i], side = middle[j];
        const p = (k: number) => edge[k] + t * (end[k] - edge[k]) + s * (side[k] - edge[k]);
        return [p(0) + edge[0] * 0.015, p(1) + (edge[1] - 11) * 0.015, p(2)];
      };
      for (let k = 0; k < 5; k++) {
        const t = 0.08 + 0.16 * k, s = random() * 0.15;
        m.triangle(onBark(t, s), onBark(t + 0.054, s + 0.11), onBark(t + 0.13, s), 0xff480a, 2);
      }
    }
  }
}

function fallenTree(m: Facets): void {
  splitWood(m, 134, 16, true);
  // Splayed roots crowning the uphill end, with broken side branches.
  for (let i = -3; i <= 3; i++) {
    const x = i * 12;
    const y = 48 - Math.abs(i) * 10 + (i % 2) * 5;
    const z = 70 + 7 * Math.sin(i * 7);
    m.loft(5, [
      [0, 9, 12, i * 2, 64], [y * 0.66, 5, 6, x * 0.62, z],
      [y, 2.4, 3, x, z - 6], [y + 5, 0, 0, x - 4, z + 5],
    ], i % 2 ? BARK : CHAR);
  }
  m.loft(5, [[7, 5, 5, 8, -29], [19, 4, 4, 28, -41], [27, 0, 0, 33, -57]], COAL);
  m.loft(5, [[9, 5, 5, -10, 31], [24, 3, 4, -19, 14], [32, 0, 0, -31, 7]], CHAR);
}

function burntTree(m: Facets, fork: boolean, far: boolean): void {
  if (fork) {
    m.loft(7, [[-12, 19, 17], [14, 11, 12], [52, 9, 8, -6], [81, 6, 5, 10, 3],
      [103, 4, 3, 12, -1], [122, 0, 0, 27, -8]], COAL, 0.28);
    m.loft(6, [[39, 8, 8, -3], [64, 6, 5, -22], [92, 3, 3, -24, 6],
      [109, 0, 0, -39, 12]], CHAR);
    m.loft(5, [[59, 5, 5, -20], [76, 3, 3, -40, -8], [80, 0, 0, -54, -19]], BARK);
    m.loft(5, [[70, 5, 4, 6], [87, 3, 2, 31], [86, 0, 0, 49, 7]], CHAR);
    m.loft(5, [[88, 3, 3, 11], [101, 2, 2, 8, 15], [107, 0, 0, 1, 24]], BARK);
  } else {
    m.loft(far ? 4 : 7, [[-12, 14, 12], [23, 8, 8], [85, 6, 6, 4, -1],
      [137, 3.8, 3.4, 12, -3], [151, 0, 0, 11, -7]], COAL);
    for (let i = 0; i < (far ? 4 : 8); i++) {
      const y = 61 + i * 11;
      const x = 2 + i * 1.4;
      const dx = Math.sin(i * 2.4 + 1) * (27 - i);
      const dz = Math.cos(i * 2.4 + 1) * (26 - i);
      const rise = i % 3 ? 12 : -4;
      m.loft(far ? 3 : 4, [[y, 3, 3, x, -2], [y + 6, 1.7, 1.8, x + dx * 0.6, dz * 0.6],
        [y + rise, 0, 0, x + dx, dz]], CHAR);
      if (!far && i % 2 === 0) {
        m.loft(4, [[y + 5, 1.6, 1.6, x + dx * 0.58, dz * 0.58],
          [y + 16, 0, 0, x + dx * 0.72, dz * 0.4]], BARK);
      }
    }
    if (far) return;
    m.loft(4, [[125, 3, 3, 10, -4], [144, 0, 0, 18, 4]], BARK);
  }
  // Projecting buttresses give the trunks a ragged silhouette at eye level.
  for (let i = 0; i < 6; i++) {
    const x = Math.cos(i * 2.4), z = Math.sin(i * 2.4);
    const reach = (fork ? 31 : 22) + i;
    m.loft(4, [[-8, 7, 6, reach * x, reach * z], [8, 4, 5, x * 14, z * 14],
      [26 + i * 3, 0, 0, x * 6, z * 6]], i % 2 ? CHAR : BARK);
  }
}

function basalt(m: Facets): void {
  const corners: Point[] = [[22, 14, 4], [15, 20, 21], [-12, 17, 19],
    [-24, 12, 2], [-16, 19, -16], [4, 24, -21], [20, 14, -14]];
  const foot = corners.map(([x,, z]): Point => [x * 1.15, -19, z * 1.13]);
  const crest = corners.map(([x, y, z]): Point => [x * 0.69 - 2, y * 0.55 + 15, z * 0.61]);
  for (let i = 0; i < corners.length; i++) {
    const j = (i + 1) % corners.length;
    m.triangle(foot[i], foot[j], corners[i], 0x2a2a30);
    m.triangle(corners[i], foot[j], corners[j], 0x38373e);
    m.triangle(corners[i], corners[j], crest[i], i % 3 ? 0x48474e : 0x626064);
    m.triangle(crest[i], corners[j], crest[j], 0x514f55);
    m.triangle(crest[i], crest[j], [-4, 31, -6], i % 3 ? 0x898589 : 0x77767c);
  }
}

export function burntModel(kind: Kind, far = false): Facets {
  const model = new Facets();
  switch (kind) {
    case "basalt": basalt(model); break;
    case "log": fallenTree(model); break;
    case "stump": splitWood(model, 27, 13); break;
    default: burntTree(model, kind === "fork", far);
  }
  return model;
}
