import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PLAYABLE_BOUNDS, type MapBounds } from "./MapLayout";
import type { GroundMesh } from "@babylonjs/core/Meshes/groundMesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { Scene } from "@babylonjs/core/scene";
import { CollisionWorld } from "./CollisionWorld";
import type { CollisionObstacle } from "./CollisionWorld";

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

type TerrainColorWriter = (
  colors: Float32Array, offset: number, x: number, z: number, height: number, normalY: number,
) => void;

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

  static createGround(
    scene: Scene,
    material: StandardMaterial,
    heightAt: (x: number, z: number) => number,
    colorAt: TerrainColorWriter,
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
  heightAt: (x: number, z: number) => number,
  colorAt: TerrainColorWriter,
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
