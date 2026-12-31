import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom } from "../MapLayout";
import { Facets } from "../SceneryModels";
import { Terrain } from "../Terrain";
import { createIgloos } from "./Igloos";
import { iceHeight, IGLOOS, RIFTS, riftAxis, writeIceColor } from "./IceLayout";
import { createPolarScenery } from "./PolarScenery";
import { Icefall } from "./Icefall";
import { followRidges, IceTraversal } from "./IceTraversal";
import { createPolarSky } from "./PolarSky";

export function createIceAge(
  scene: Scene,
  camera: ArcRotateCamera,
  ambient: HemisphericLight,
  sunlight: DirectionalLight,
  shadows: ShadowGenerator,
) {
  scene.fogColor.set(0.64, 0.83, 0.95);
  scene.fogStart = 290;
  scene.fogEnd = 4200;
  ambient.intensity = 0.84;
  ambient.diffuse.set(0.63, 0.81, 1);
  ambient.groundColor.set(0.24, 0.44, 0.7);
  sunlight.diffuse.set(1, 0.97, 0.89);
  sunlight.intensity = 0.87;

  const snow = new StandardMaterial("glacier", scene);
  snow.specularColor.setAll(0.045);
  snow.diffuseTexture = frostTexture(scene);
  const terrain = Terrain.createGround(scene, snow, iceHeight, writeIceColor, chunk => {
    // Only split the tiles cut by crevasses into separate ice facets.
    if (chunk.getBoundingInfo().boundingBox.minimum.y < -70) chunk.convertToFlatShadedMesh();
  });
  followRidges(camera, terrain);
  createPolarSky(scene, camera, terrain);
  createPolarScenery(scene, terrain, shadows);
  createIgloos(scene, terrain, shadows, IGLOOS);
  markRamps(scene, terrain, snow);
  return {
    terrain,
    traversal: new IceTraversal(terrain),
    icefall: new Icefall(scene, terrain, shadows),
    minimap: iceMap(terrain),
  };
}

function frostTexture(scene: Scene): DynamicTexture {
  const texture = new DynamicTexture("wind-blown-snow", 1024, scene, true);
  const ctx = texture.getContext();
  const random = createRandom(917);
  ctx.fillStyle = "#f7fcff";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 3100; i++) {
    const x = random() * 1024;
    const y = random() * 1024;
    const width = 1.8 + random() ** 6 * 21;
    const h = 1 + random() * 4;
    ctx.fillStyle = i % 2 ? "#ffffff" : "#dae9f8";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y - h * 0.5);
    ctx.lineTo(x + width * 0.41, y + h);
    ctx.fill();
  }
  texture.update();
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = texture.vScale = 8;
  return texture;
}

function markRamps(scene: Scene, terrain: Terrain, material: StandardMaterial): void {
  const flags = new Facets();
  for (const rift of RIFTS) {
    for (let z = rift.south + 145; z < rift.north + 85; z += 175) {
      for (const side of [-1, 1]) {
        const x = riftAxis(rift, z) + side * (rift.halfWidth - 58);
        const y = terrain.getHeightAt(x, z);
        flags.loft(6, [[y - 4, 1.6, 1.6, x, z], [y + 38, 1.6, 1.6, x, z]], 0x283a5b);
        flags.loft(6, [[y + 18, 1.8, 1.8, x, z], [y + 27, 1.8, 1.8, x, z]], 0xff8122);
        flags.triangle([x, y + 37, z], [x + 22 * side, y + 31, z + 6], [x, y + 25, z], 0xff5118, 1.9);
        flags.triangle([x, y + 25, z], [x + 22 * side, y + 31, z + 6], [x, y + 37, z], 0xff5118, 1.9);
      }
    }
  }
  flags.mesh("ramp-flags", scene).material = material;
}

function iceMap(terrain: Terrain): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const size = 440;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const { minX, maxZ } = terrain.playableBounds;
  const scale = terrain.mapSize / size;
  // Relief shading is sampled from the very same triangles used by the player.
  const relief = ctx.createImageData(size, size);
  const heights = new Float32Array(size);
  for (let row = 0; row < size; row++) {
    let last = 0;
    for (let col = 0; col < size; col++) {
      const y = terrain.getHeightAt(minX + col * scale, maxZ - row * scale);
      const shade = ((row ? heights[col] - y : 0) + (col ? last - y : 0)) * 0.32;
      const level = Math.max(15, Math.min(86, 39 + y / 12 + shade));
      const pixel = (row * size + col) * 4;
      relief.data[pixel] = level * 1.35 + Math.max(0, level - 50) * 2.4;
      relief.data[pixel + 1] = level * 2.98;
      relief.data[pixel + 2] = level * 2.98 + 31;
      relief.data[pixel + 3] = 255;
      last = heights[col] = y;
    }
  }
  ctx.putImageData(relief, 0, 0);
  for (const site of IGLOOS) {
    const x = (site.x - minX) / scale;
    const y = (maxZ - site.z) / scale;
    ctx.fillStyle = "#102e49";
    ctx.beginPath();
    ctx.arc(x, y + 3, 10, Math.PI, 2 * Math.PI);
    ctx.fill();
    ctx.fillRect(x - 10, y + 2, 20, 4);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x, y + 3, 7, Math.PI, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = "#ec7422";
    ctx.fillRect(x - 2.5, y - 1, 5, 5);
  }
  return canvas;
}
