import { MaterialPluginBase } from "@babylonjs/core/Materials/materialPluginBase";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import type { MapContext, MapWorld } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { createReliefMap } from "../../ReliefMap";
import { Terrain } from "../../Terrain";
import { followRidges } from "../../TerrainTraversal";
import { createFallenTree, LOG } from "./FallenTree";
import { createGrove } from "./Grove";
import { createMorning } from "./Morning";
import { ELDER, LOOKOUT, redwoodHeight, START, TRAILS, writeDuff } from "./RedwoodLayout";

export function createRedwoodForest(context: MapContext): MapWorld {
  const { scene, camera, ambient, sunlight } = context;
  scene.fogColor.set(0.54, 0.72, 0.8);
  scene.fogStart = 145;
  scene.fogEnd = 2310;
  ambient.intensity = 0.78;
  ambient.diffuse.set(0.79, 0.85, 1);
  ambient.groundColor.set(0.56, 0.38, 0.44);
  sunlight.diffuse.set(1, 0.85, 0.58);
  sunlight.intensity = 1.05;
  const soil = new StandardMaterial("redwood-soil", scene);
  new TrailWear(soil, "needle-cover", 190, {}, true, true);
  soil.diffuseTexture = forestFloor(scene);
  soil.specularColor.setAll(0);
  const terrain = Terrain.createGround(scene, soil, redwoodHeight, writeDuff);
  followRidges(camera, terrain, START.yaw, 1.48, 208);
  const trees = createGrove(context, terrain);
  const traversal = createFallenTree(context, terrain, { ...START, yaw: 0.93 });
  createMorning(context, terrain);
  return { terrain, traversal, minimap: forestMap(terrain, trees), maxDeltaSeconds: 0.1 };
}

// Expose smoother soil where feet have worn away the needles.
class TrailWear extends MaterialPluginBase {
  override getCustomCode(type: string): Record<string, string> {
    if (type === "vertex") return {
      CUSTOM_VERTEX_DEFINITIONS: "varying float wear;",
      CUSTOM_VERTEX_MAIN_END: "wear = color.a;",
    };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: "varying float wear;",
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `
        float worn = smoothstep(.22, .85, wear + .15*(baseColor.r - .5));
        baseColor.rgb = mix(baseColor.rgb, vColor.rgb * vec3(.96,.82,.73), .63*worn);`,
    };
  }
}

function forestFloor(scene: Scene): DynamicTexture {
  const texture = new DynamicTexture("redwood-needles", 1024, scene, true);
  const ctx = texture.getContext();
  const random = createRandom(9817);
  ctx.fillStyle = "#e3c9b7";
  ctx.fillRect(0, 0, 1024, 1024);
  // Broken chips of bark below a finer mat of overlapping needles.
  for (let i = 0; i < 35000; i++) {
    const angle = random() * Math.PI * 2;
    const x = random() * 1024, y = random() * 1024;
    const chip = i < 2600;
    const length = 4 + random() * (chip ? 44 : 25);
    const width = chip ? 4 + 13 * random() : 1.3 + random() * 2.2;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    ctx.fillStyle = ["#51213270", "#bc613740", "#fff292ab", "#66373772", "#fff6e8a4"][i % 5];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + length * dx - width * dy, y + length * dy + width * dx);
    ctx.lineTo(x + length * dx * 1.24, y + length * dy * 1.24);
    ctx.lineTo(x + width * dy * 0.15, y - width * dx * 0.15);
    ctx.closePath();
    ctx.fill();
  }
  texture.update();
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = texture.vScale = 13;
  texture.anisotropicFilteringLevel = 4;
  return texture;
}

function forestMap(terrain: Terrain, trees: { x: number; z: number; width: number }[]) {
  const { canvas, ctx, minX, maxZ, scale } = createReliefMap(terrain, (height, slope) => {
    const sun = Math.min(55, Math.max(-39, slope * 1.6 + height * 0.1));
    return [87 + sun, 109 + sun, 59 + sun * 0.59];
  });
  const u = (x: number) => (x - minX) / scale;
  const v = (z: number) => (maxZ - z) / scale;
  for (const tree of trees) {
    ctx.fillStyle = "#1631267d";
    ctx.beginPath();
    ctx.arc(u(tree.x), v(tree.z), 3.6 * tree.width, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.beginPath();
  for (const path of TRAILS) {
    ctx.moveTo(u(path[0][0]), v(path[0][1]));
    for (const [x, z] of path) ctx.lineTo(u(x), v(z));
  }
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#eda46c";
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(u(LOG.start), v(LOG.z));
  ctx.lineTo(u(LOG.end), v(LOG.z));
  ctx.strokeStyle = "#462119";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = "#ffdb9b";
  ctx.lineWidth = 2.4;
  ctx.stroke();
  const x = u(ELDER.x), y = v(ELDER.z);
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 7 : 11;
    ctx.lineTo(x + r * Math.cos(i * Math.PI / 8), y + r * Math.sin(i * Math.PI / 8));
  }
  ctx.closePath();
  ctx.fillStyle = "#12342a";
  ctx.fill();
  ctx.strokeStyle = "#c7ed95";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, 2 * Math.PI);
  ctx.fillStyle = "#f9ab55";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(u(LOOKOUT.x) - 6, v(LOOKOUT.z));
  ctx.lineTo(u(LOOKOUT.x), v(LOOKOUT.z) - 10);
  ctx.lineTo(u(LOOKOUT.x) + 6, v(LOOKOUT.z));
  ctx.closePath();
  ctx.fillStyle = "#604136";
  ctx.fill();
  ctx.strokeStyle = "#fff0cf";
  ctx.stroke();
  return canvas;
}
