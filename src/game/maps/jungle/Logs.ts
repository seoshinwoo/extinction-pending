import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { MapContext } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { Batch } from "../../Scenery";
import { Facets } from "../../SceneryModels";
import type { Terrain } from "../../Terrain";
import { LOG_AXIS_Y, LOG_RADIUS, LOGS } from "./JungleLayout";

type Point = [number, number, number];

// One strip of bark unrolled over the upper half of the trunk. Wear reveals pale
// wood along the crown, with tapered splits following the grain around knots.
function trunk({ scene, shadows }: MapContext): Batch {
  const random = createRandom(1944);
  const wood = new DynamicTexture("rain-polished-bark", { width: 512, height: 2048 }, scene, true);
  const ctx = wood.getContext();
  ctx.fillStyle = "#713b29";
  ctx.fillRect(0, 0, 512, 2048);
  for (let layer = 0; layer < 3; layer++) {
    const r = 173 - 37 * layer;
    ctx.fillStyle = ["#874a2e", "#a25e36", "#c58448"][layer];
    ctx.beginPath();
    for (const side of [1, -1]) {
      for (let i = 0; i <= 32; i++) {
        const y = (side === 1 ? i : 32 - i) * 64;
        ctx.lineTo(256 + side * (r + random() * 45 - 22) + 15 * Math.sin(y / 127), y);
      }
    }
    ctx.fill();
  }
  for (let i = 0; i < 1250; i++) {
    const x = random() * 512, y = random() * 2360 - 312;
    const length = 16 + 330 * random() ** 3, width = 1 + random() ** 2 * 10;
    const curve = 8 * Math.sin(y / 115);
    ctx.fillStyle = i % 2 ? "#44170f54" : "#ffe39d47";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + curve, y + length * 0.25, x + curve, y + length);
    ctx.lineTo(x + curve + width, y + length * 0.36);
    ctx.fill();
  }
  for (let i = 0; i < 11; i++) {
    const x = 94 + random() * 324, y = 145 + i * 170;
    for (let j = 4; j > 0; j--) {
      ctx.fillStyle = j % 2 ? "#52251bba" : "#f9bd6c77";
      ctx.beginPath();
      ctx.moveTo(x, y - j * 15);
      ctx.quadraticCurveTo(x + j * 10, y, x, y + j * 16);
      ctx.quadraticCurveTo(x - j * 8, y + 10, x, y - j * 15);
      ctx.fill();
    }
  }
  wood.update();
  const bark = new StandardMaterial("fallen-trunk", scene);
  bark.diffuseTexture = wood;
  bark.specularColor.setAll(0.08);

  // Local +Z runs along the log. Sample the same circle as logHeight and
  // leave the walking surface free of raised detail for lightning warnings.
  const mesh = new Mesh("log-bridges", scene);
  const data = new VertexData();
  data.positions = [];
  data.normals = [];
  data.uvs = [];
  data.indices = [];
  for (let i = 0; i <= 48; i++) {
    const u = i / 48, a = (u - 0.5) * Math.PI;
    const x = Math.sin(a), y = Math.cos(a);
    for (const end of [-1, 1]) {
      data.positions.push(x * LOG_RADIUS, LOG_AXIS_Y + y * LOG_RADIUS, end);
      data.normals.push(x, y, 0);
      data.uvs.push(u, end > 0 ? 1 : 0);
    }
    const n = 2 * i;
    if (i) data.indices.push(n - 2, n, n - 1, n - 1, n, n + 1);
  }
  data.applyToMesh(mesh);
  mesh.isPickable = false;
  mesh.receiveShadows = true;
  shadows.addShadowCaster(mesh);
  return new Batch(mesh, bark);
}

function shoot(m: Facets, x: number, y: number, z: number, size: number): void {
  for (let i = 0; i < 9; i++) {
    const dx = size * Math.cos(i * 2.4), dz = size * Math.sin(i * 2.4);
    const h = y + size * (1 + i % 4 * 0.27);
    const base: Point = [x, y - 2, z];
    const tip: Point = [x + dx, h, z + dz];
    const ridge: Point = [x + dx * 0.23, h - size * 0.39, z + dz * 0.23];
    for (const side of [-0.14, 0.14]) {
      const edge: Point = [ridge[0] + side * dz, h - size * 0.57, ridge[2] - side * dx];
      m.triangle(base, edge, ridge, 0x498336);
      m.triangle(ridge, edge, tip, i % 2 ? 0x7cba36 : 0xb3cb3c);
    }
  }
}

function branch(m: Facets, side: number, z: number): void {
  // Torn sapwood and a recessed, lighter cross section at the broken end.
  const ring = (i: number, r: number, reach: number): Point => {
    const a = i * Math.PI / 4;
    const split = i % 3 === 1 ? 4 : 0;
    return [side * (reach + split), 8 + (reach - 27) * 0.69 + r * Math.cos(a), z + r * Math.sin(a)];
  };
  for (let i = 0; i < 8; i++) {
    const base = ring(i, 10, 22), next = ring(i + 1, 10, 22);
    const tip = ring(i, 6, 47), end = ring(i + 1, 6, 47);
    m.triangle(base, tip, next, 0x713b2a);
    m.triangle(tip, end, next, 0x924f2e);
    m.triangle(tip, end, [side * 46, 21, z], i % 2 ? 0xefad64 : 0xe8a158);
  }
}

export function createLogs(context: MapContext, terrain: Terrain): void {
  const bark = trunk(context);
  const random = createRandom(6146);
  const growth = new StandardMaterial("riverbank", context.scene);
  growth.specularColor.setAll(0.035);
  growth.backFaceCulling = false;
  growth.twoSidedLighting = true;
  for (const { x, z, alongZ, halfLength } of LOGS) {
    const yaw = alongZ ? 0 : Math.PI / 2;
    bark.add({ x, y: 0, z, yaw, width: 1, height: 1, depth: halfLength }, 1);
    const m = new Facets();
    for (const side of [-1, 1]) {
      branch(m, side, side * (36 + random() * 34));
      // Moss pillows and small tiers of orange bracket fungi cling to the flanks.
      for (let i = 0; i < 11; i++) {
        const t = (random() - 0.5) * (halfLength * 2 - 90);
        const u = side * (24 + random() * 5);
        const y = LOG_AXIS_Y + Math.sqrt(LOG_RADIUS ** 2 - u ** 2);
        m.loft(6, [[y - 4, 6, 14, u, t], [y + 2, 5, 11, u, t], [y + 4, 3, 7, u - side * 2, t]],
          i % 2 ? 0x739e2e : 0x599033, 0.4);
        if (i % 4 === 1) {
          shoot(m, u, y + 3, t, 4);
          m.loft(4, [[-1, 0.7, 0.7, side * 35, t + 2], [y - 2, 1, 1, side * 33, t],
            [y + 3, 1, 1, u, t]], 0x477937);
          for (let j = 0; j < 4; j++) {
            const h = y - 1 - j * 2.6;
            m.triangle([side * 33, h, t], [side * 37, h - 3, t + (j % 2 ? 6 : -3)],
              [side * 35, h - 5, t], j % 2 ? 0x89ae30 : 0x629537);
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const t = -side * 46 + 6 * i;
        const h = 5 + i * 3, u = side * (32 - i);
        m.loft(8, [[h - 3, 3, 4, u, t], [h, 7, 8, u, t]], 0xffce83);
        m.loft(8, [[h, 7, 8, u, t], [h + 1.3, 5, 6, u, t], [h + 2, 3, 4, u, t]], 0xe96627);
      }
      for (const end of [-1, 1]) {
        for (let i = 0; i < 5; i++) {
          const u = side * (45 + random() * 31);
          const t = end * (halfLength - 120 + random() * 70);
          const y = terrain.getHeightAt(x + (alongZ ? u : t), z + (alongZ ? t : -u));
          shoot(m, u, y, t, 6 + random() * 7);
        }
      }
    }
    const detail = m.mesh("log-moss", context.scene);
    detail.material = growth;
    detail.position.set(x, 0, z);
    detail.rotation.y = yaw;
    detail.addLODLevel(1650, null);
    detail.freezeWorldMatrix();
    context.shadows.addShadowCaster(detail);
  }
  bark.upload();
}
