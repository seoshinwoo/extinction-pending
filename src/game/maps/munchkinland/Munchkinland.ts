import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import type { MapContext, MapWorld } from "../../MapDefinition";
import { createRandom, mix, smoothstep } from "../../MapLayout";
import { Terrain } from "../../Terrain";
import { followRidges, TerrainTraversal } from "../../TerrainTraversal";
import { createCavern } from "./Cavern";
import { createFlowers } from "./Flowers";
import { createLake } from "./Lake";
import {
  CENTER,
  ENTRANCE,
  flowerCover,
  heightAt,
  islandRadius,
  lupineShare,
  rampX,
  rimRadius,
  START,
  WATER,
} from "./Layout";
import { createMinimap } from "./Minimap";
import { createSky } from "./Sky";
import { createTrees } from "./Trees";
import { createTwister } from "./Twister";

export function createMunchkinland(context: MapContext): MapWorld {
  const { scene, camera, ambient, sunlight } = context;
  scene.fogColor.set(0.91, 0.72, 0.75);
  scene.fogStart = 1350;
  scene.fogEnd = 9600;
  ambient.intensity = 0.86;
  ambient.diffuse.set(0.76, 0.79, 1);
  ambient.groundColor.set(0.43, 0.43, 0.63);
  sunlight.diffuse.set(1, 0.86, 0.59);
  sunlight.intensity = 1;
  const ground = new StandardMaterial("wildflower-downs", scene);
  ground.diffuseTexture = gravel(scene);
  ground.specularColor.setAll(0.02);
  const terrain = Terrain.createGround(scene, ground, heightAt, writeColor);
  followRidges(camera, terrain, START.yaw, 1.34, 185);
  camera.onAfterCheckInputsObservable.add(() => {
    const aspect = scene.getEngine().getAspectRatio(camera);
    camera.fov = Math.max(0.96, Math.min(1.54, 2 * Math.atan(0.43 / aspect)));
    camera.targetScreenOffset.y = -camera.radius * 0.193;
  });
  createSky(context, terrain);
  createCavern(context, terrain);
  createLake(context, terrain);
  createTrees(context, terrain);
  createFlowers(context, terrain);
  const twister = createTwister(context, terrain);
  const minimap = createMinimap(terrain);

  return {
    terrain,
    minimap: minimap.canvas,
    maxDeltaSeconds: 0.1,
    traversal: new TerrainTraversal(terrain, { ...START, yaw: 1.15 }),
    update(dt, player) {
      minimap.update(twister(dt, player));
      const depth = smoothstep(0, 310, -player.mesh.position.y);
      scene.fogStart = mix(1350, 190, depth);
      scene.fogEnd = mix(9600, 1950, depth);
      scene.fogColor.set(mix(0.91, 0.08, depth), mix(0.72, 0.29, depth), mix(0.75, 0.5, depth));
      ambient.diffuse.set(mix(0.76, 0.49, depth), mix(0.79, 0.74, depth), 1);
    },
  };
}

function writeColor(colors: Float32Array, offset: number, x: number, z: number, y: number, up: number) {
  const dx = x - CENTER.x,
    dz = z - CENTER.z;
  const r = Math.hypot(dx, dz);
  const variation = 0.93 + 0.07 * Math.sin(137 * x + 27 * z);
  const a = Math.atan2(dz, dx);
  const ramp = z >= ENTRANCE && dz < 0 && Math.abs(x - rampX(z)) < 194;
  let red: number, green: number, blue: number;
  if (r < rimRadius(a) + 9 || ramp) {
    const sand = smoothstep(0.38, 0.95, up);
    const grass = smoothstep(7, 61, islandRadius(a) - r);
    const light = 0.58 + 0.36 * smoothstep(-340, 60, y) + 0.3 * sand;
    red = light * mix(0.31 + 0.27 * sand, 0.45, grass);
    green = light * mix(0.4 + 0.1 * sand, 0.78, grass);
    blue = light * mix(0.57 - 0.14 * sand, 0.18, grass);
    if (y <= WATER) {
      red = 0.1;
      green = 0.46;
      blue = 0.62;
    }
  } else {
    // Echo the flower swaths beyond the distance at which individual petals
    // can be resolved. Ochre banks and exposed earth mark the erosion channels.
    const cover = flowerCover(x, z);
    const violet = smoothstep(0.26, 0.9, lupineShare(x, z));
    const tint = 0.25 + 0.63 * Math.abs(violet - 0.5) + 0.11 * Math.sin(z * 0.07 + x * 0.02);
    const grass = cover * smoothstep(0.51, 0.86, up);
    red = mix(0.72, mix(0.28, mix(0.9, 0.46, violet), tint), grass);
    green = mix(0.42, mix(0.52, mix(0.67, 0.23, violet), tint), grass);
    blue = mix(0.23, mix(0.086, mix(0.08, 0.83, violet), tint), grass);
  }
  colors[offset] = red * variation;
  colors[offset + 1] = green * variation;
  colors[offset + 2] = blue * variation;
  colors[offset + 3] = 1;
}

function gravel(scene: Scene) {
  const texture = new DynamicTexture("prairie-grit", 1024, scene, true);
  const ctx = texture.getContext();
  const random = createRandom(485);
  ctx.fillStyle = "#f8f6ef";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9250; i++) {
    const x = random() * 1024,
      y = random() * 1024;
    const w = 1 + random() ** 3 * 8;
    const side = random() < 0.5 ? -1 : 1;
    ctx.fillStyle = i % 3 ? "#6f453529" : "#3b244044";
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.lineTo(x + w * random(), y - w * 0.6 * side);
    ctx.lineTo(x + w, y + w * 0.5 * side);
    ctx.lineTo(x - w * random(), y + w * 0.4 * side);
    ctx.fill();
  }
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = texture.vScale = 11;
  texture.update();
  return texture;
}
