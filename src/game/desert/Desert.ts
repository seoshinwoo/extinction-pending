import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom } from "../MapLayout";
import { createReliefMap } from "../ReliefMap";
import { Terrain } from "../Terrain";
import { followRidges, TerrainTraversal } from "../TerrainTraversal";
import { CAVES, DESERT_START, desertHeight, sandColor } from "./DesertLayout";
import { createDesertScenery } from "./DesertScenery";
import { createSkyAndWater } from "./SkyAndWater";
import { createCaves } from "./SandCaves";
import { Sunbeams } from "./Sunbeams";

export function createDesert(
  scene: Scene,
  camera: ArcRotateCamera,
  ambient: HemisphericLight,
  sunlight: DirectionalLight,
  shadows: ShadowGenerator,
) {
  scene.fogColor.set(1, 0.81, 0.59);
  scene.fogStart = 330;
  scene.fogEnd = 4600;
  ambient.intensity = 0.77;
  ambient.diffuse.set(0.71, 0.83, 1);
  ambient.groundColor.set(0.75, 0.48, 0.34);
  sunlight.diffuse.set(1, 0.91, 0.74);
  sunlight.intensity = 0.91;
  const sand = new StandardMaterial("desert-sand", scene);
  sand.specularColor.setAll(0);
  sand.diffuseTexture = sandTexture(scene);
  const terrain = Terrain.createGround(scene, sand, desertHeight, sandColor);
  followRidges(camera, terrain, DESERT_START.yaw, 1.44, 194);
  createSkyAndWater(scene, camera, terrain);
  createCaves(scene, camera, terrain, shadows);
  createDesertScenery(scene, terrain, shadows);
  return {
    terrain,
    traversal: new TerrainTraversal(terrain, { ...DESERT_START, yaw: 1.1 }),
    hazard: new Sunbeams(scene, camera, terrain),
    minimap: desertMap(terrain),
  };
}

function sandTexture(scene: Scene): DynamicTexture {
  const texture = new DynamicTexture("wind-ripples", 1024, scene, true);
  const ctx = texture.getContext();
  const random = createRandom(6131);
  ctx.fillStyle = "#fffaf5";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 41; i++) {
    const x = random() * 800 + 15;
    const y = random() * 888 + 20;
    const length = 50 + random() * 135;
    for (let j = 0; j < 5; j++) {
      const start = x + random() * 31;
      const row = y + j * 18;
      const end = start + length * (0.64 + random() * 0.36);
      ctx.fillStyle = j % 2 ? "#f1dfd1ad" : "#ebcbb977";
      ctx.beginPath();
      ctx.moveTo(start, row);
      ctx.quadraticCurveTo((start + end) / 2, row + 13, end, row - 9);
      ctx.quadraticCurveTo((start + end) / 2, row + 21, start, row);
      ctx.fill();
    }
  }
  for (let i = 0; i < 5400; i++) {
    ctx.fillStyle = i % 3 ? "#fffeff" : "#e9cfbf";
    ctx.fillRect(random() * 1024, random() * 1024, 1 + random() ** 3 * 9, 1 + random() * 3);
  }
  texture.update();
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = texture.vScale = 9;
  return texture;
}

function desertMap(terrain: Terrain): HTMLCanvasElement {
  const { canvas, ctx, minX, maxZ, scale } = createReliefMap(terrain, (height, slope) => {
    if (height < 0) return [15, 169, 195];
    if (height < 14) return [97, 153, 58];
    const shade = Math.min(32, Math.max(-42, slope * 1.6));
    const warmth = Math.min(110, height * 0.24) - shade;
    return [255 - warmth * 0.65, 201 - warmth, 117 - warmth * 0.71];
  });
  for (const site of CAVES) {
    const x = (site.x - minX) / scale;
    const y = (maxZ - site.z) / scale;
    ctx.beginPath();
    ctx.moveTo(x - 10, y + 6);
    ctx.lineTo(x - 7, y - 5);
    ctx.lineTo(x - 2, y - 9);
    ctx.lineTo(x + 6, y - 7);
    ctx.lineTo(x + 10, y + 6);
    ctx.closePath();
    ctx.fillStyle = "#ad522d";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#fff0bc";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y + 2, 5, Math.PI, 2 * Math.PI);
    ctx.lineTo(x + 5, y + 6);
    ctx.lineTo(x - 5, y + 6);
    ctx.fillStyle = "#402327";
    ctx.fill();
  }
  return canvas;
}
