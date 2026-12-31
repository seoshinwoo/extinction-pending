import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  ashCover,
  createRandom,
  fractalNoise,
  METEOR_SHELTER_CONFIGURATIONS,
  mix,
  PLAYABLE_BOUNDS,
  PLAYER_START_POSITION,
  smoothstep,
  trailDistance,
  VOLCANO_POSITION,
  woodland,
} from "./MapLayout";
import type { MapBounds } from "./MapLayout";
import { plantLandscape } from "./Planting";
import { Scenery } from "./Scenery";
import { GroundMesh } from "@babylonjs/core/Meshes/groundMesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Scene } from "@babylonjs/core/scene";
import { CollisionWorld } from "./CollisionWorld";
import type { CollisionObstacle } from "./CollisionWorld";

export { PLAYER_START_POSITION, VOLCANO_POSITION };

const MAP_SIZE = PLAYABLE_BOUNDS.maxX - PLAYABLE_BOUNDS.minX;
const VISUAL_PADDING = 3_000;
const VISUAL_MIN_X = PLAYABLE_BOUNDS.minX - VISUAL_PADDING;
const VISUAL_MIN_Z = PLAYABLE_BOUNDS.minZ - VISUAL_PADDING;
const VISUAL_SIZE = MAP_SIZE + VISUAL_PADDING * 2;
const CHUNKS_PER_AXIS = 5;
const CHUNK_SIZE = VISUAL_SIZE / CHUNKS_PER_AXIS;
export const TERRAIN_GRID_STEP = 37.5;
const CHUNK_SUBDIVISIONS = CHUNK_SIZE / TERRAIN_GRID_STEP;

interface MeteorShelterRegion {
  x: number;
  z: number;
  yaw: number;
  rectangular?: boolean;
  roofHalfWidth: number;
  roofHalfDepth: number;
  safeHalfWidth: number;
  safeHalfDepth: number;
  roofHeight: number;
}

export interface TerrainSurface {
  readonly mapSize: number;
  readonly playableBounds: MapBounds;
  addCollisionObstacle(obstacle: CollisionObstacle): number;
  addCollisionTriangleSurface(positions: Float32Array): number;
  constrainPosition(position: Vector3): void;
  getHeightAt(x: number, z: number): number;
  getMeteorImpactHeightAt(x: number, z: number): number;
  isUnderMeteorShelter(x: number, z: number): boolean;
  removeCollisionObstacle(id: number): void;
  removeCollisionTriangleSurface(id: number): void;
  resolveCollisions(
    position: Vector3,
    radius: number,
    height: number,
    ignoredObstacleIds?: ReadonlySet<number>,
  ): void;
  updateCollisionObstacle(id: number, obstacle: CollisionObstacle): void;
  updateCollisionTriangleSurface(id: number, positions: Float32Array): void;
}

export class Terrain implements TerrainSurface {
  readonly mapSize = MAP_SIZE;
  readonly playableBounds = PLAYABLE_BOUNDS;
  private readonly chunks: readonly GroundMesh[];
  private readonly collisionWorld: CollisionWorld;
  private readonly meteorShelters: MeteorShelterRegion[] = [];

  private constructor(chunks: readonly GroundMesh[], collisionWorld: CollisionWorld) {
    this.chunks = chunks;
    this.collisionWorld = collisionWorld;
  }

  static create(scene: Scene, shadows?: ShadowGenerator): Terrain {
    const terrain = Terrain.createGround(
      scene,
      createTerrainMaterial(scene),
      sampleTerrainHeight,
      writeTerrainColor,
    );
    const scenery = new Scenery(terrain);
    plantLandscape(scenery, terrain);
    createMeteorShelters(scenery, terrain);
    scenery.render(scene, shadows);
    return terrain;
  }

  static createGround(
    scene: Scene,
    material: StandardMaterial,
    heightAt: typeof sampleTerrainHeight,
    colorAt: typeof writeTerrainColor,
    finishChunk?: (ground: GroundMesh) => void,
  ): Terrain {
    const chunks: GroundMesh[] = [];

    for (let zIndex = 0; zIndex < CHUNKS_PER_AXIS; zIndex += 1) {
      for (let xIndex = 0; xIndex < CHUNKS_PER_AXIS; xIndex += 1) {
        const chunk = createTerrainChunk(scene, material, xIndex, zIndex, heightAt, colorAt);
        finishChunk?.(chunk);
        chunks.push(chunk);
      }
    }

    return new Terrain(chunks, new CollisionWorld());
  }

  addCollisionObstacle(obstacle: CollisionObstacle): number {
    return this.collisionWorld.add(obstacle);
  }

  addCollisionTriangleSurface(positions: Float32Array): number {
    return this.collisionWorld.addTriangleSurface(positions);
  }

  constrainPosition(position: Vector3): void {
    const { minX, maxX, minZ, maxZ } = this.playableBounds;
    position.x = Math.max(minX, Math.min(maxX, position.x));
    position.z = Math.max(minZ, Math.min(maxZ, position.z));
  }

  getHeightAt(x: number, z: number): number {
    const xIndex = Math.max(
      0,
      Math.min(CHUNKS_PER_AXIS - 1, Math.floor((x - VISUAL_MIN_X) / CHUNK_SIZE)),
    );
    const zIndex = Math.max(
      0,
      Math.min(
        CHUNKS_PER_AXIS - 1,
        // Babylon ground tiles include the +Z edge and exclude the -Z edge.
        Math.ceil((z - VISUAL_MIN_Z) / CHUNK_SIZE) - 1,
      ),
    );
    const chunk = this.chunks[zIndex * CHUNKS_PER_AXIS + xIndex];
    return chunk.getHeightAtCoordinates(x, z);
  }

  getMeteorImpactHeightAt(x: number, z: number): number {
    let impactHeight = this.getHeightAt(x, z);
    for (const shelter of this.meteorShelters) {
      if (isInsideShelter(x, z, shelter, false)) {
        impactHeight = Math.max(impactHeight, shelter.roofHeight);
      }
    }
    return impactHeight;
  }

  isUnderMeteorShelter(x: number, z: number): boolean {
    return this.meteorShelters.some((shelter) => isInsideShelter(x, z, shelter, true));
  }

  addMeteorShelter(shelter: MeteorShelterRegion): void {
    this.meteorShelters.push(shelter);
  }

  removeCollisionObstacle(id: number): void {
    this.collisionWorld.remove(id);
  }

  removeCollisionTriangleSurface(id: number): void {
    this.collisionWorld.removeTriangleSurface(id);
  }

  resolveCollisions(
    position: Vector3,
    radius: number,
    height: number,
    ignoredObstacleIds?: ReadonlySet<number>,
  ): void {
    this.collisionWorld.resolve(position, radius, height, ignoredObstacleIds);
  }

  updateCollisionObstacle(id: number, obstacle: CollisionObstacle): void {
    this.collisionWorld.update(id, obstacle);
  }

  updateCollisionTriangleSurface(id: number, positions: Float32Array): void {
    this.collisionWorld.updateTriangleSurface(id, positions);
  }
}

function createTerrainChunk(
  scene: Scene,
  material: StandardMaterial,
  xIndex: number,
  zIndex: number,
  heightAt: typeof sampleTerrainHeight,
  colorAt: typeof writeTerrainColor,
): GroundMesh {
  const centerX = VISUAL_MIN_X + CHUNK_SIZE * (xIndex + 0.5);
  const centerZ = VISUAL_MIN_Z + CHUNK_SIZE * (zIndex + 0.5);
  const ground = MeshBuilder.CreateGround(
    `terrain-${xIndex}-${zIndex}`,
    {
      width: CHUNK_SIZE,
      height: CHUNK_SIZE,
      subdivisions: CHUNK_SUBDIVISIONS,
      updatable: true,
    },
    scene,
  );
  ground.position.set(centerX, 0, centerZ);

  const positions = ground.getVerticesData(VertexBuffer.PositionKind);
  if (!positions) {
    throw new Error("지형 위치 버퍼를 생성할 수 없습니다.");
  }

  const vertexCount = positions.length / 3;
  const normals = new Float32Array(positions.length);
  const colors = new Float32Array(vertexCount * 4);
  const normalStep = 12;

  for (let vertex = 0; vertex < vertexCount; vertex += 1) {
    const positionOffset = vertex * 3;
    const colorOffset = vertex * 4;
    const worldX = positions[positionOffset] + centerX;
    const worldZ = positions[positionOffset + 2] + centerZ;
    const height = heightAt(worldX, worldZ);
    positions[positionOffset + 1] = height;

    const left = heightAt(worldX - normalStep, worldZ);
    const right = heightAt(worldX + normalStep, worldZ);
    const back = heightAt(worldX, worldZ - normalStep);
    const front = heightAt(worldX, worldZ + normalStep);
    const normalX = left - right;
    const normalY = normalStep * 2;
    const normalZ = back - front;
    const inverseLength = 1 / Math.hypot(normalX, normalY, normalZ);
    normals[positionOffset] = normalX * inverseLength;
    normals[positionOffset + 1] = normalY * inverseLength;
    normals[positionOffset + 2] = normalZ * inverseLength;

    colorAt(colors, colorOffset, worldX, worldZ, height, normals[positionOffset + 1]);
  }

  ground.setVerticesData(VertexBuffer.PositionKind, positions);
  ground.setVerticesData(VertexBuffer.NormalKind, normals);
  ground.setVerticesData(VertexBuffer.ColorKind, colors);
  ground.material = material;
  ground.useVertexColors = true;
  ground.hasVertexAlpha = false;
  ground.receiveShadows = true;
  ground.isPickable = false;
  ground.refreshBoundingInfo();
  ground.computeWorldMatrix(true);
  ground.updateCoordinateHeights();
  ground.freezeWorldMatrix();
  return ground;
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

function isInsideShelter(
  x: number,
  z: number,
  shelter: MeteorShelterRegion,
  safeInteriorOnly: boolean,
): boolean {
  const deltaX = x - shelter.x;
  const deltaZ = z - shelter.z;
  const rightOffset = deltaX * Math.cos(shelter.yaw) - deltaZ * Math.sin(shelter.yaw);
  const forwardOffset = deltaX * Math.sin(shelter.yaw) + deltaZ * Math.cos(shelter.yaw);
  const halfWidth = safeInteriorOnly ? shelter.safeHalfWidth : shelter.roofHalfWidth;
  const halfDepth = safeInteriorOnly ? shelter.safeHalfDepth : shelter.roofHalfDepth;
  if (shelter.rectangular) {
    return Math.abs(rightOffset) <= halfWidth && Math.abs(forwardOffset) <= halfDepth;
  }
  return (
    (rightOffset * rightOffset) / (halfWidth * halfWidth) +
      (forwardOffset * forwardOffset) / (halfDepth * halfDepth) <=
    1
  );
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
