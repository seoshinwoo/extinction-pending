import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Scene } from "@babylonjs/core/scene";
import { createRandom, fractalNoise, mix, PLAYABLE_BOUNDS, smoothstep } from "../../MapLayout";
import { Terrain } from "../../Terrain";
import { ashCover, METEOR_SHELTER_CONFIGURATIONS, PLAYER_START_POSITION, trailDistance, VOLCANO_POSITION, woodland } from "./VolcanoLayout";
import { plantLandscape } from "./Planting";
import { Scenery } from "./VolcanoScenery";

export function createVolcanoTerrain(scene: Scene, shadows: ShadowGenerator): Terrain {
  const terrain = Terrain.createGround(scene, createTerrainMaterial(scene), sampleTerrainHeight, writeTerrainColor);
  const scenery = new Scenery(terrain);
  plantLandscape(scenery, terrain);
  createMeteorShelters(scenery, terrain);
  scenery.render(scene, shadows);
  return terrain;
}

function createTerrainMaterial(scene: Scene): StandardMaterial {
  const material = new StandardMaterial("terrain-material", scene);
  material.specularColor.setAll(0);
  // One sparse atlas of small, low-contrast flecks. The larger colour
  // changes come from world-space vertex colours shared across chunk seams.
  const texture = new DynamicTexture("meadow-flecks", 1024, scene, true);
  const context = texture.getContext();
  context.fillStyle = "#f6f6f6";
  context.fillRect(0, 0, 1024, 1024);
  const random = createRandom(99);
  for (let i = 0; i < 2700; i++) {
    const x = 25 + random() * 974;
    const z = 25 + random() * 974;
    const size = 1 + random() ** 4 * 14;
    context.fillStyle = i % 3 ? "#ffffff" : "#e7e5e2";
    context.beginPath();
    context.moveTo(x - size, z);
    context.lineTo(x - size * 0.35, z + size * 0.46);
    context.lineTo(x + size, z + size * 0.13);
    context.lineTo(x + size * 0.64, z - size * 0.27);
    context.lineTo(x, z - size * 0.6);
    context.fill();
  }
  texture.update();
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = texture.vScale = 5;
  material.diffuseTexture = texture;
  return material;
}

const PRAIRIE = [0.62, 0.69, 0.29];
const WOODS = [0.255, 0.48, 0.32];
const CLAY = [0.84, 0.615, 0.38];
const SHALE = [0.43, 0.36, 0.38];

function writeTerrainColor(
  colors: Float32Array,
  offset: number,
  x: number,
  z: number,
  height: number,
  normalY: number,
): void {
  const woods = woodland(x, z);
  const flecks = fractalNoise(x / 136, z / 136, 2);
  const warmth = fractalNoise(x / 470 + 5, z / 470 + 16, 3);
  const ash = ashCover(x, z);
  const slope = smoothstep(0.02, 0.12, 1 - normalY);
  const rock = Math.max(slope, smoothstep(52, 205, height), ash * 0.91);
  const trail = 1 - smoothstep(18, 58 + warmth * 35, trailDistance(x, z) + (flecks - 0.5) * 32);
  const soil = Math.max(trail, smoothstep(0.59, 0.84, warmth) * (1 - woods));
  const variation = 0.9 + 0.12 * flecks + 0.08 * warmth + ash * (warmth - 0.5) * 0.24;
  for (let i = 0; i < 3; i++) {
    const meadow = mix(PRAIRIE[i], WOODS[i], woods);
    const earth = mix(meadow, CLAY[i], soil);
    colors[offset + i] = mix(earth, SHALE[i], rock * (1 - trail * 0.34)) * variation;
  }
  colors[offset + 3] = 1;
}

function createMeteorShelters(scenery: Scenery, terrain: Terrain): void {
  const random = createRandom(0xc4aeb04d);
  for (const { x, z, yaw, scale } of METEOR_SHELTER_CONFIGURATIONS) {
    const center = terrain.getHeightAt(x, z);
    const right = Math.cos(yaw) * scale;
    const forward = Math.sin(yaw) * scale;
    const local = (u: number, v: number): [number, number] => [
      x + u * right + v * forward,
      z - u * forward + v * right,
    ];

    const wall = (u: number, v: number, radius: number): void => {
      const [wx, wz] = local(u, v);
      const ground = terrain.getHeightAt(wx, wz);
      const height = center + (46 + random() * 4) * scale - ground;
      scenery.place("wall", wx, wz, yaw + random() * 1.5, radius * scale, height, radius * scale);
      terrain.addCollisionObstacle({
        x: wx,
        z: wz,
        radius: radius * 0.91 * scale,
        minY: ground - 3,
        maxY: center + 62 * scale,
      });
    };
    for (const side of [-1, 1]) {
      for (const v of [-24, 1, 25]) wall(side * 32, v, 12 + random() * 2);
      for (const v of [-33, -12, 15, 36]) {
        const [px, pz] = local(side * (44 + random() * 7), v);
        scenery.place(v < 0 ? "fern" : "bush", px, pz, yaw + v, scale * 1.36);
      }
      const [tx, tz] = local(side * 27, -17);
      scenery.place("bush", tx, tz, yaw, scale * 0.8, scale * 0.8, scale, center + 53 * scale);
    }
    for (const u of [-20, 0, 20]) wall(u, 42, 13);
    scenery.place("roof", x, z, yaw, 49 * scale, 12 * scale, 54 * scale, center + 45 * scale);
    const [capX, capZ] = local(-7, 8);
    scenery.place(
      "moss",
      capX,
      capZ,
      yaw - 0.3,
      30 * scale,
      7 * scale,
      34 * scale,
      center + 55 * scale,
    );

    const [cx, cz] = local(0, -1.5);
    terrain.addMeteorShelter({
      x: cx,
      z: cz,
      yaw,
      roofHalfWidth: 37 * scale,
      roofHalfDepth: 45 * scale,
      safeHalfWidth: 18.5 * scale,
      safeHalfDepth: 34 * scale,
      roofHeight: center + 62 * scale,
    });
  }
}

function sampleTerrainHeight(x: number, z: number): number {
  const warpX = (fractalNoise(x * 0.0003 + 17, z * 0.0003 - 31, 3) - 0.5) * 560;
  const warpZ = (fractalNoise(x * 0.0003 - 83, z * 0.0003 + 61, 3) - 0.5) * 560;
  const warpedX = x + warpX;
  const warpedZ = z + warpZ;
  const broad = (fractalNoise(warpedX * 0.00042, warpedZ * 0.00042, 5) - 0.5) * 104;
  const rolling = (fractalNoise(warpedX * 0.00125 + 101, warpedZ * 0.00125 - 53, 4) - 0.5) * 34;
  const rough = (fractalNoise(warpedX * 0.0048 - 29, warpedZ * 0.0048 + 73, 3) - 0.5) * 12;
  let height = broad + rolling + rough;

  const spawnX = x - PLAYER_START_POSITION.x;
  const spawnZ = z - PLAYER_START_POSITION.z;
  const nearbyRockHill = 1 - smoothstep(140, 680, Math.hypot(spawnX - 750, spawnZ - 950));
  const nearbySoilBasin = 1 - smoothstep(160, 760, Math.hypot(spawnX + 350, spawnZ - 900));
  height += nearbyRockHill * 32 - nearbySoilBasin * 7;

  const spawnBlend = smoothstep(
    70,
    340,
    Math.hypot(spawnX, spawnZ),
  );
  height *= spawnBlend;

  const volcanoDistance = Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z);
  const volcanoPlateau = 1 - smoothstep(2_700, 4_100, volcanoDistance);
  height = height * (1 - volcanoPlateau * 0.88) + 34 * volcanoPlateau * 0.88;

  const edgeCoordinate = boundaryCoordinate(x, z);
  const ridgeRise = smoothstep(-350, 850, edgeCoordinate);
  const ridgeFall = 1 - smoothstep(1_350, 2_700, edgeCoordinate);
  const ridgeVariation = 185 + fractalNoise(x * 0.0008 + 313, z * 0.0008 - 227, 4) * 105;
  height += ridgeRise * ridgeFall * ridgeVariation;
  return height;
}

function boundaryCoordinate(x: number, z: number): number {
  const irregularity = (fractalNoise(x * 0.00055 + 419, z * 0.00055 - 337, 3) - 0.5) * 310;
  const { minX, maxX, minZ, maxZ } = PLAYABLE_BOUNDS;
  return Math.max(minX - x, x - maxX, minZ - z, z - maxZ) + irregularity;
}
