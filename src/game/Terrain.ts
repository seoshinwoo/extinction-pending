import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { GroundMesh } from "@babylonjs/core/Meshes/groundMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Scene } from "@babylonjs/core/scene";
import { CollisionWorld } from "./CollisionWorld";
import type { CollisionObstacle } from "./CollisionWorld";

const MAP_SIZE = 20_000;
const MAP_HALF_SIZE = MAP_SIZE / 2;
const VISUAL_SIZE = 24_000;
const VISUAL_HALF_SIZE = VISUAL_SIZE / 2;
const PLAYABLE_HALF_SIZE = 9_000;
const CHUNKS_PER_AXIS = 5;
const CHUNK_SIZE = VISUAL_SIZE / CHUNKS_PER_AXIS;
const CHUNK_SUBDIVISIONS = 128;
export const PLAYER_START_POSITION = { x: -7_000, z: -7_000 } as const;
export const VOLCANO_POSITION = { x: 5_500, z: 5_500 } as const;

const GRASS = [0.37, 0.47, 0.17] as const;
const SOIL = [0.48, 0.32, 0.19] as const;
const ROCK = [0.44, 0.46, 0.43] as const;
const BASALT = [0.22, 0.21, 0.2] as const;

interface MeteorShelterConfiguration {
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

interface MeteorShelterRegion {
  x: number;
  z: number;
  yaw: number;
  roofHalfWidth: number;
  roofHalfDepth: number;
  safeHalfWidth: number;
  safeHalfDepth: number;
  roofHeight: number;
}

const METEOR_SHELTER_CONFIGURATIONS: readonly MeteorShelterConfiguration[] = [
  { x: -5_250, z: -4_250, yaw: 0.62, scale: 1.08 },
  { x: -2_650, z: -5_350, yaw: 2.14, scale: 0.92 },
  { x: -2_050, z: -1_650, yaw: 0.18, scale: 1.16 },
  { x: 850, z: -3_550, yaw: 2.72, scale: 0.88 },
  { x: 1_350, z: 250, yaw: 0.82, scale: 1.04 },
  { x: -4_350, z: 2_450, yaw: 1.72, scale: 1.22 },
  { x: 400, z: 5_150, yaw: 2.3, scale: 0.96 },
  { x: 6_450, z: -2_750, yaw: 0.34, scale: 1.12 },
  { x: 7_500, z: 1_450, yaw: 2.86, scale: 0.9 },
] as const;

export interface TerrainSurface {
  readonly mapSize: number;
  readonly playableHalfExtent: number;
  addCollisionObstacle(obstacle: CollisionObstacle): number;
  addCollisionTriangleSurface(positions: Float32Array): void;
  constrainPosition(position: Vector3): void;
  getHeightAt(x: number, z: number): number;
  getMeteorImpactHeightAt(x: number, z: number): number;
  isUnderMeteorShelter(x: number, z: number): boolean;
  removeCollisionObstacle(id: number): void;
  resolveCollisions(position: Vector3, radius: number, height: number): void;
  updateCollisionObstacle(id: number, obstacle: CollisionObstacle): void;
}

export class Terrain implements TerrainSurface {
  readonly mapSize = MAP_SIZE;
  readonly playableHalfExtent = PLAYABLE_HALF_SIZE;
  private readonly chunks: readonly GroundMesh[];
  private readonly collisionWorld: CollisionWorld;
  private readonly meteorShelters: MeteorShelterRegion[] = [];

  private constructor(
    chunks: readonly GroundMesh[],
    collisionWorld: CollisionWorld,
  ) {
    this.chunks = chunks;
    this.collisionWorld = collisionWorld;
  }

  static create(scene: Scene): Terrain {
    const material = createTerrainMaterial(scene);
    const chunks: GroundMesh[] = [];

    for (let zIndex = 0; zIndex < CHUNKS_PER_AXIS; zIndex += 1) {
      for (let xIndex = 0; xIndex < CHUNKS_PER_AXIS; xIndex += 1) {
        chunks.push(createTerrainChunk(scene, material, xIndex, zIndex));
      }
    }

    const terrain = new Terrain(chunks, new CollisionWorld());
    createRockFields(scene, terrain);
    createMeteorShelters(scene, terrain);
    createForest(scene, terrain);
    return terrain;
  }

  addCollisionObstacle(obstacle: CollisionObstacle): number {
    return this.collisionWorld.add(obstacle);
  }

  addCollisionTriangleSurface(positions: Float32Array): void {
    this.collisionWorld.addTriangleSurface(positions);
  }

  constrainPosition(position: Vector3): void {
    position.x = Math.max(
      -this.playableHalfExtent,
      Math.min(this.playableHalfExtent, position.x),
    );
    position.z = Math.max(
      -this.playableHalfExtent,
      Math.min(this.playableHalfExtent, position.z),
    );
  }

  getHeightAt(x: number, z: number): number {
    const xIndex = Math.max(
      0,
      Math.min(
        CHUNKS_PER_AXIS - 1,
        Math.floor((x + VISUAL_HALF_SIZE) / CHUNK_SIZE),
      ),
    );
    const zIndex = Math.max(
      0,
      Math.min(
        CHUNKS_PER_AXIS - 1,
        Math.floor((z + VISUAL_HALF_SIZE) / CHUNK_SIZE),
      ),
    );
    const chunk = this.chunks[zIndex * CHUNKS_PER_AXIS + xIndex];
    return chunk.getHeightAtCoordinates(x, z);
  }

  getMeteorImpactHeightAt(x: number, z: number): number {
    let impactHeight = this.getHeightAt(x, z);
    for (const shelter of this.meteorShelters) {
      if (isInsideShelterEllipse(x, z, shelter, false)) {
        impactHeight = Math.max(impactHeight, shelter.roofHeight);
      }
    }
    return impactHeight;
  }

  isUnderMeteorShelter(x: number, z: number): boolean {
    return this.meteorShelters.some((shelter) =>
      isInsideShelterEllipse(x, z, shelter, true),
    );
  }

  addMeteorShelter(shelter: MeteorShelterRegion): void {
    this.meteorShelters.push(shelter);
  }

  removeCollisionObstacle(id: number): void {
    this.collisionWorld.remove(id);
  }

  resolveCollisions(position: Vector3, radius: number, height: number): void {
    this.collisionWorld.resolve(position, radius, height);
  }

  updateCollisionObstacle(id: number, obstacle: CollisionObstacle): void {
    this.collisionWorld.update(id, obstacle);
  }
}

function createTerrainChunk(
  scene: Scene,
  material: StandardMaterial,
  xIndex: number,
  zIndex: number,
): GroundMesh {
  const centerX = -VISUAL_HALF_SIZE + CHUNK_SIZE * (xIndex + 0.5);
  const centerZ = -VISUAL_HALF_SIZE + CHUNK_SIZE * (zIndex + 0.5);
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
    const height = sampleTerrainHeight(worldX, worldZ);
    positions[positionOffset + 1] = height;

    const left = sampleTerrainHeight(worldX - normalStep, worldZ);
    const right = sampleTerrainHeight(worldX + normalStep, worldZ);
    const back = sampleTerrainHeight(worldX, worldZ - normalStep);
    const front = sampleTerrainHeight(worldX, worldZ + normalStep);
    const normalX = left - right;
    const normalY = normalStep * 2;
    const normalZ = back - front;
    const inverseLength = 1 / Math.hypot(normalX, normalY, normalZ);
    normals[positionOffset] = normalX * inverseLength;
    normals[positionOffset + 1] = normalY * inverseLength;
    normals[positionOffset + 2] = normalZ * inverseLength;

    writeTerrainColor(
      colors,
      colorOffset,
      worldX,
      worldZ,
      height,
      normals[positionOffset + 1],
    );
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
  material.diffuseColor.set(1, 1, 1);
  material.ambientColor.set(0.2, 0.22, 0.16);
  material.specularColor.set(0.015, 0.015, 0.015);

  const diffuseTexture = createTerrainDiffuseTexture(scene);
  diffuseTexture.wrapU = Texture.WRAP_ADDRESSMODE;
  diffuseTexture.wrapV = Texture.WRAP_ADDRESSMODE;
  diffuseTexture.uScale = 32;
  diffuseTexture.vScale = 32;
  material.diffuseTexture = diffuseTexture;

  const detailTexture = createTerrainDetailTexture(scene);
  detailTexture.wrapU = Texture.WRAP_ADDRESSMODE;
  detailTexture.wrapV = Texture.WRAP_ADDRESSMODE;
  detailTexture.uScale = 45;
  detailTexture.vScale = 45;
  material.detailMap.texture = detailTexture;
  material.detailMap.diffuseBlendLevel = 0.08;
  material.detailMap.bumpLevel = 0.24;
  material.detailMap.isEnabled = true;
  return material;
}

function createTerrainDiffuseTexture(scene: Scene): RawTexture {
  const size = 128;
  const pixels = new Uint8Array(size * size * 3);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const angleX = (x / size) * Math.PI * 2;
      const angleY = (y / size) * Math.PI * 2;
      const pattern =
        Math.sin(angleX * 3 + angleY * 2) * 0.45 +
        Math.cos(angleX * 5 - angleY * 7) * 0.24 +
        Math.sin(angleX * 11 + angleY * 13) * 0.1;
      const shade = 0.92 + pattern * 0.035;
      const offset = (y * size + x) * 3;
      pixels[offset] = toByte(255 * shade * 1.015);
      pixels[offset + 1] = toByte(255 * shade);
      pixels[offset + 2] = toByte(255 * shade * 0.97);
    }
  }

  return RawTexture.CreateRGBTexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
}

function createTerrainDetailTexture(scene: Scene): RawTexture {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  const detailHeight = (x: number, y: number): number => {
    const angleX = (x / size) * Math.PI * 2;
    const angleY = (y / size) * Math.PI * 2;
    return (
      Math.sin(angleX * 3 + angleY * 2) * 0.36 +
      Math.sin(angleX * 7 - angleY * 5) * 0.2 +
      Math.cos(angleX * 13 + angleY * 11) * 0.1
    );
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const offset = (y * size + x) * 4;
      const height = detailHeight(x, y);
      const deltaX = detailHeight((x + 1) % size, y) - height;
      const deltaY = detailHeight(x, (y + 1) % size) - height;
      pixels[offset] = toByte(128 + height * 48);
      pixels[offset + 1] = toByte(128 - deltaY * 70);
      pixels[offset + 2] = 128;
      pixels[offset + 3] = toByte(128 - deltaX * 70);
    }
  }

  return RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
}

function writeTerrainColor(
  colors: Float32Array,
  offset: number,
  x: number,
  z: number,
  height: number,
  normalY: number,
): void {
  const moisture = fractalNoise(x * 0.00062 + 31, z * 0.00062 - 47, 4);
  const regionNoise = fractalNoise(x * 0.00038 - 113, z * 0.00038 + 79, 4);
  const rockyNoise = 1 - Math.abs(
    fractalNoise(x * 0.0009 + 211, z * 0.0009 - 167, 3) * 2 - 1,
  );
  const slope = smoothstep(0.035, 0.19, 1 - normalY);
  const altitude = smoothstep(38, 135, height);
  const volcanoDistance = Math.hypot(
    x - VOLCANO_POSITION.x,
    z - VOLCANO_POSITION.z,
  );
  const volcanic = 1 - smoothstep(2_000, 5_200, volcanoDistance);
  const boundary = smoothstep(8_650, MAP_HALF_SIZE + 350, boundaryCoordinate(x, z));
  const spawnDistance = Math.hypot(
    x - PLAYER_START_POSITION.x,
    z - PLAYER_START_POSITION.z,
  );
  const meadow = 1 - smoothstep(180, 720, spawnDistance);
  const nearbyRockPatch =
    (1 - smoothstep(160, 620, Math.hypot(x + 6_250, z + 6_050))) * 0.82;
  const nearbySoilPatch =
    (1 - smoothstep(140, 680, Math.hypot(x + 7_350, z + 6_100))) * 0.9;
  const rockWeight = Math.max(
    slope,
    altitude * 0.78,
    smoothstep(0.72, 0.9, rockyNoise) * 0.76,
    boundary * 0.82,
    nearbyRockPatch,
  ) * (1 - meadow * 0.88);
  const basaltWeight = Math.max(volcanic * 0.9, boundary * 0.28);
  const soilWeight =
    (1 - rockWeight) *
    Math.max(
      smoothstep(0.36, 0.66, regionNoise + (0.52 - moisture) * 0.75),
      nearbySoilPatch,
    ) *
    (1 - meadow * 0.92);
  const grassWeight = Math.max(0, 1 - rockWeight - soilWeight);
  const variation =
    0.9 + fractalNoise(x * 0.006 + 13, z * 0.006 - 19, 2) * 0.18;

  const stoneR = ROCK[0] * (1 - basaltWeight) + BASALT[0] * basaltWeight;
  const stoneG = ROCK[1] * (1 - basaltWeight) + BASALT[1] * basaltWeight;
  const stoneB = ROCK[2] * (1 - basaltWeight) + BASALT[2] * basaltWeight;
  colors[offset] =
    (GRASS[0] * grassWeight + SOIL[0] * soilWeight + stoneR * rockWeight) *
    variation;
  colors[offset + 1] =
    (GRASS[1] * grassWeight + SOIL[1] * soilWeight + stoneG * rockWeight) *
    variation;
  colors[offset + 2] =
    (GRASS[2] * grassWeight + SOIL[2] * soilWeight + stoneB * rockWeight) *
    variation;
  colors[offset + 3] = 1;
}

function createRockFields(scene: Scene, terrain: Terrain): void {
  const rockMaterial = new StandardMaterial("rock-field-material", scene);
  rockMaterial.diffuseColor.set(0.31, 0.32, 0.3);
  rockMaterial.specularColor.set(0.025, 0.025, 0.025);

  const paleRockMaterial = new StandardMaterial("pale-rock-material", scene);
  paleRockMaterial.diffuseColor.set(0.4, 0.41, 0.38);
  paleRockMaterial.specularColor.set(0.02, 0.02, 0.02);

  const basaltMaterial = new StandardMaterial("boundary-rock-material", scene);
  basaltMaterial.diffuseColor.set(0.2, 0.19, 0.18);
  basaltMaterial.specularColor.set(0.015, 0.015, 0.015);

  const boulderMatrices: number[] = [];
  const slabMatrices: number[] = [];
  const spireMatrices: number[] = [];
  const boundaryMatrices: number[] = [];
  const random = createRandom(0x0e17c710);

  const addRock = (
    target: number[],
    x: number,
    z: number,
    radius: number,
    height: number,
    yaw: number,
    leanX: number,
    leanZ: number,
    depthScale = 1,
    solid = true,
    walkableTop = false,
  ): void => {
    const groundHeight = sampleTerrainHeight(x, z);
    const matrix = Matrix.Compose(
      new Vector3(radius, height, radius * depthScale),
      Quaternion.RotationYawPitchRoll(yaw, leanX, leanZ),
      new Vector3(x, groundHeight + height * 0.72, z),
    );
    matrix.copyToArray(target, target.length);

    if (solid) {
      const colliderRadius = Math.max(
        1.5,
        radius * Math.min(0.82, depthScale * 0.78),
      );
      const colliderSpan = Math.max(0, radius * 0.72 - colliderRadius * 0.45);
      const colliderCount = walkableTop
        ? Math.max(
            1,
            Math.min(
              5,
              Math.ceil((colliderSpan * 2) / (colliderRadius * 1.35)),
            ),
          )
        : 1;

      for (let collider = 0; collider < colliderCount; collider += 1) {
        const offset =
          colliderCount === 1
            ? 0
            : -colliderSpan +
              (collider / (colliderCount - 1)) * colliderSpan * 2;
        terrain.addCollisionObstacle({
          x: x + Math.cos(yaw) * offset,
          z: z - Math.sin(yaw) * offset,
          radius: colliderRadius,
          minY: groundHeight,
          maxY: groundHeight + height * 1.65,
          walkableTop,
        });
      }
    }
  };

  const addCluster = (centerX: number, centerZ: number, count: number): void => {
    const clusterRadius = 22 + random() * 52;
    for (let rock = 0; rock < count; rock += 1) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * clusterRadius;
      const x = centerX + Math.cos(angle) * distance;
      const z = centerZ + Math.sin(angle) * distance;
      const shape = random();

      if (shape < 0.58) {
        const radius = 2.5 + random() * 9.5;
        addRock(
          boulderMatrices,
          x,
          z,
          radius,
          radius * (0.65 + random() * 1.45),
          random() * Math.PI * 2,
          (random() - 0.5) * 0.42,
          (random() - 0.5) * 0.42,
          0.65 + random() * 0.75,
        );
      } else if (shape < 0.84) {
        const radius = 7 + random() * 16;
        addRock(
          slabMatrices,
          x,
          z,
          radius,
          2.5 + random() * 7,
          random() * Math.PI * 2,
          (random() - 0.5) * 0.16,
          (random() - 0.5) * 0.16,
          0.55 + random() * 0.65,
          true,
          true,
        );
      } else {
        const radius = 4 + random() * 9;
        addRock(
          spireMatrices,
          x,
          z,
          radius,
          17 + random() * 42,
          random() * Math.PI * 2,
          (random() - 0.5) * 0.3,
          (random() - 0.5) * 0.3,
          0.6 + random() * 0.55,
        );
      }
    }
  };

  [
    [-6_650, -6_600],
    [-7_550, -6_350],
    [-6_200, -7_450],
    [-5_600, -5_900],
    [-3_100, -2_750],
    [350, 620],
    [3_800, 3_350],
  ].forEach(([x, z], index) => addCluster(x, z, 7 + index * 2));

  let generatedClusters = 0;
  for (let attempt = 0; attempt < 9_500 && generatedClusters < 1_150; attempt += 1) {
    const x = (random() * 2 - 1) * 8_700;
    const z = (random() * 2 - 1) * 8_700;
    if (
      Math.hypot(
        x - PLAYER_START_POSITION.x,
        z - PLAYER_START_POSITION.z,
      ) < 420 ||
      Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z) < 3_450 ||
      isNearMeteorShelter(x, z, 145)
    ) {
      continue;
    }

    const rocky = getRockiness(x, z);
    if (random() > 0.16 + rocky * 0.72) {
      continue;
    }

    addCluster(x, z, 5 + Math.floor(random() * 10));
    generatedClusters += 1;
  }

  let landmarkCount = 0;
  for (let attempt = 0; attempt < 2_500 && landmarkCount < 260; attempt += 1) {
    const x = (random() * 2 - 1) * 8_550;
    const z = (random() * 2 - 1) * 8_550;
    if (
      Math.hypot(
        x - PLAYER_START_POSITION.x,
        z - PLAYER_START_POSITION.z,
      ) < 900 ||
      Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z) < 3_650 ||
      isNearMeteorShelter(x, z, 175) ||
      random() > 0.22 + getRockiness(x, z) * 0.72
    ) {
      continue;
    }

    const radius = 14 + random() * 30;
    const isMonolith = random() < 0.58;
    addRock(
      isMonolith ? spireMatrices : slabMatrices,
      x,
      z,
      radius,
      isMonolith ? 42 + random() * 82 : 8 + random() * 15,
      random() * Math.PI * 2,
      (random() - 0.5) * 0.22,
      (random() - 0.5) * 0.22,
      0.65 + random() * 0.7,
      true,
      !isMonolith,
    );
    landmarkCount += 1;
  }

  for (let side = 0; side < 4; side += 1) {
    for (let index = 0; index < 140; index += 1) {
      const along = -10_400 + (index / 139) * 20_800 + (random() - 0.5) * 120;
      const edge = 9_320 + random() * 950;
      const x = side < 2 ? (side === 0 ? -edge : edge) : along;
      const z = side < 2 ? along : side === 2 ? -edge : edge;
      const radius = 11 + random() * 27;
      addRock(
        boundaryMatrices,
        x,
        z,
        radius,
        18 + random() * 42,
        random() * Math.PI * 2,
        (random() - 0.5) * 0.26,
        (random() - 0.5) * 0.26,
        0.7 + random() * 0.75,
        false,
      );
    }
  }

  createThinInstancedRocks(
    scene,
    "boulder-field",
    rockMaterial,
    boulderMatrices,
    2,
  );
  createThinInstancedRocks(
    scene,
    "rock-slab-field",
    paleRockMaterial,
    slabMatrices,
    4,
  );
  createThinInstancedRocks(
    scene,
    "rock-spire-field",
    rockMaterial,
    spireMatrices,
    3,
  );
  createThinInstancedRocks(
    scene,
    "boundary-rock-field",
    basaltMaterial,
    boundaryMatrices,
    1,
  );
}

function createMeteorShelters(scene: Scene, terrain: Terrain): void {
  const caveMaterial = new StandardMaterial("meteor-shelter-rock", scene);
  caveMaterial.diffuseColor.set(0.255, 0.265, 0.25);
  caveMaterial.specularColor.set(0.018, 0.018, 0.016);

  const caveAccentMaterial = new StandardMaterial(
    "meteor-shelter-rock-accent",
    scene,
  );
  caveAccentMaterial.diffuseColor.set(0.34, 0.335, 0.31);
  caveAccentMaterial.specularColor.set(0.015, 0.015, 0.014);

  const structuralMatrices: number[] = [];
  const accentMatrices: number[] = [];
  const roofSlabMatrices: number[] = [];
  const random = createRandom(0xc4aeb04d);

  for (const configuration of METEOR_SHELTER_CONFIGURATIONS) {
    const { x, z, yaw, scale } = configuration;
    const forwardX = Math.sin(yaw);
    const forwardZ = Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const centerGround = sampleTerrainHeight(x, z);
    const roofBottom = centerGround + 40 * scale;
    const roofHeight = centerGround + 62 * scale;

    const getWorldPosition = (
      rightOffset: number,
      forwardOffset: number,
    ): { x: number; z: number } => ({
      x: x + rightX * rightOffset + forwardX * forwardOffset,
      z: z + rightZ * rightOffset + forwardZ * forwardOffset,
    });

    const addCaveRock = (
      target: number[],
      rightOffset: number,
      forwardOffset: number,
      radiusX: number,
      height: number,
      radiusZ: number,
      centerY: number,
      rotationOffset: number,
      leanX: number,
      leanZ: number,
    ): void => {
      const world = getWorldPosition(rightOffset, forwardOffset);
      appendTransform(
        target,
        new Vector3(radiusX, height, radiusZ),
        Quaternion.RotationYawPitchRoll(
          yaw + rotationOffset,
          leanX,
          leanZ,
        ),
        new Vector3(world.x, centerY, world.z),
      );
    };

    const wallRightOffset = 31 * scale;
    const wallForwardOffsets = [-24, 1, 25] as const;
    for (const side of [-1, 1] as const) {
      wallForwardOffsets.forEach((forwardOffset, wallIndex) => {
        const world = getWorldPosition(
          side * wallRightOffset,
          forwardOffset * scale,
        );
        const ground = sampleTerrainHeight(world.x, world.z);
        const radius = (10.5 + random() * 2.8) * scale;
        const height = (27 + random() * 7) * scale;
        addCaveRock(
          wallIndex === 1 ? accentMatrices : structuralMatrices,
          side * wallRightOffset,
          forwardOffset * scale,
          radius * (0.92 + random() * 0.18),
          height,
          radius * (0.82 + random() * 0.2),
          ground + height * 0.7,
          (random() - 0.5) * 0.48,
          (random() - 0.5) * 0.16,
          side * (0.06 + random() * 0.08),
        );
        terrain.addCollisionObstacle({
          x: world.x,
          z: world.z,
          radius: radius * 0.86,
          minY: ground,
          maxY: roofHeight,
        });
      });
    }

    const backForwardOffset = 42 * scale;
    for (const rightOffset of [-20, 0, 20]) {
      const world = getWorldPosition(rightOffset * scale, backForwardOffset);
      const ground = sampleTerrainHeight(world.x, world.z);
      const radius = (11 + random() * 2.5) * scale;
      const height = (24 + random() * 7) * scale;
      addCaveRock(
        rightOffset === 0 ? accentMatrices : structuralMatrices,
        rightOffset * scale,
        backForwardOffset,
        radius,
        height,
        radius * (0.85 + random() * 0.18),
        ground + height * 0.68,
        (random() - 0.5) * 0.4,
        (random() - 0.5) * 0.15,
        (random() - 0.5) * 0.15,
      );
      terrain.addCollisionObstacle({
        x: world.x,
        z: world.z,
        radius: radius * 0.88,
        minY: ground,
        maxY: roofHeight,
      });
    }

    const slabLeanX = (random() - 0.5) * 0.055;
    const slabLeanZ = (random() - 0.5) * 0.055;
    addCaveRock(
      roofSlabMatrices,
      0,
      0,
      39 * scale,
      7.5 * scale,
      46 * scale,
      roofBottom + 7.2 * scale,
      (random() - 0.5) * 0.08,
      slabLeanX,
      slabLeanZ,
    );
    addCaveRock(
      roofSlabMatrices,
      (random() - 0.5) * 7 * scale,
      (random() - 0.5) * 6 * scale,
      29 * scale,
      4.5 * scale,
      34 * scale,
      roofBottom + 16.5 * scale,
      (random() - 0.5) * 0.16,
      slabLeanX * 0.7,
      slabLeanZ * 0.7,
    );

    const shelterCenter = getWorldPosition(0, -1.5 * scale);
    terrain.addMeteorShelter({
      x: shelterCenter.x,
      z: shelterCenter.z,
      yaw,
      roofHalfWidth: 37 * scale,
      roofHalfDepth: 45 * scale,
      safeHalfWidth: 18.5 * scale,
      safeHalfDepth: 34 * scale,
      roofHeight,
    });
  }

  createThinInstancedRocks(
    scene,
    "meteor-shelter-structure",
    caveMaterial,
    structuralMatrices,
    1,
  );
  createThinInstancedRocks(
    scene,
    "meteor-shelter-accents",
    caveAccentMaterial,
    accentMatrices,
    2,
  );
  createThinInstancedRocks(
    scene,
    "meteor-shelter-roof-slabs",
    caveAccentMaterial,
    roofSlabMatrices,
    4,
  );
}

function createForest(scene: Scene, terrain: Terrain): void {
  const trunkMaterial = new StandardMaterial("tree-trunk-material", scene);
  trunkMaterial.diffuseColor.set(0.27, 0.15, 0.075);
  trunkMaterial.specularColor.set(0.015, 0.01, 0.006);

  const deadWoodMaterial = new StandardMaterial("dead-wood-material", scene);
  deadWoodMaterial.diffuseColor.set(0.36, 0.29, 0.2);
  deadWoodMaterial.specularColor.set(0.01, 0.01, 0.008);

  const leafMaterials = [
    createMatteMaterial(scene, "leaf-dark", 0.16, 0.29, 0.1),
    createMatteMaterial(scene, "leaf-green", 0.28, 0.43, 0.13),
    createMatteMaterial(scene, "leaf-warm", 0.47, 0.34, 0.09),
  ];
  const coniferMaterials = [
    createMatteMaterial(scene, "conifer-dark", 0.1, 0.23, 0.14),
    createMatteMaterial(scene, "conifer-light", 0.17, 0.34, 0.18),
  ];

  const trunkMatrices: number[] = [];
  const deadWoodMatrices: number[] = [];
  const broadleafMatrices = [[], [], []] as number[][];
  const coniferMatrices = [[], []] as number[][];
  const random = createRandom(0x5eedc0de);

  const addTree = (
    x: number,
    z: number,
    type: "broadleaf" | "conifer" | "dead",
    sizeMultiplier: number,
  ): void => {
    const groundHeight = sampleTerrainHeight(x, z);
    const yaw = random() * Math.PI * 2;
    const leanX = (random() - 0.5) * 0.08;
    const leanZ = (random() - 0.5) * 0.08;

    if (type === "broadleaf") {
      const trunkHeight = (17 + random() * 22) * sizeMultiplier;
      const trunkRadius = (1.2 + trunkHeight * 0.045) * Math.sqrt(sizeMultiplier);
      appendTransform(
        trunkMatrices,
        new Vector3(trunkRadius, trunkHeight, trunkRadius),
        Quaternion.RotationYawPitchRoll(yaw, leanX, leanZ),
        new Vector3(x, groundHeight + trunkHeight / 2, z),
      );

      const canopyCount = 2 + Math.floor(random() * 3);
      const leafSet = broadleafMatrices[Math.floor(random() * broadleafMatrices.length)];
      for (let canopy = 0; canopy < canopyCount; canopy += 1) {
        const angle = yaw + (canopy / canopyCount) * Math.PI * 2;
        const offset = canopy === 0 ? 0 : (3 + random() * 5) * sizeMultiplier;
        const width = (8 + random() * 8) * sizeMultiplier;
        appendTransform(
          leafSet,
          new Vector3(width, width * (0.72 + random() * 0.45), width),
          Quaternion.RotationYawPitchRoll(random() * Math.PI * 2, 0, 0),
          new Vector3(
            x + Math.cos(angle) * offset,
            groundHeight + trunkHeight + (random() - 0.25) * width * 0.35,
            z + Math.sin(angle) * offset,
          ),
        );
      }

      terrain.addCollisionObstacle({
        x,
        z,
        radius: trunkRadius * 0.92,
        minY: groundHeight,
        maxY: groundHeight + trunkHeight,
      });
      return;
    }

    if (type === "conifer") {
      const trunkHeight = (24 + random() * 31) * sizeMultiplier;
      const trunkRadius = (1 + trunkHeight * 0.035) * Math.sqrt(sizeMultiplier);
      appendTransform(
        trunkMatrices,
        new Vector3(trunkRadius, trunkHeight, trunkRadius),
        Quaternion.RotationYawPitchRoll(yaw, leanX, leanZ),
        new Vector3(x, groundHeight + trunkHeight / 2, z),
      );

      const foliageSet = coniferMatrices[random() < 0.62 ? 0 : 1];
      const layerCount = 2 + Math.floor(random() * 3);
      for (let layer = 0; layer < layerCount; layer += 1) {
        const layerRatio = layer / layerCount;
        const layerWidth =
          (9 + random() * 5) * sizeMultiplier * (1 - layerRatio * 0.38);
        const layerHeight = (13 + random() * 8) * sizeMultiplier;
        appendTransform(
          foliageSet,
          new Vector3(layerWidth, layerHeight, layerWidth),
          Quaternion.RotationYawPitchRoll(yaw + layer * 0.7, 0, 0),
          new Vector3(
            x,
            groundHeight + trunkHeight * (0.52 + layerRatio * 0.28),
            z,
          ),
        );
      }

      terrain.addCollisionObstacle({
        x,
        z,
        radius: trunkRadius,
        minY: groundHeight,
        maxY: groundHeight + trunkHeight,
      });
      return;
    }

    const trunkHeight = (16 + random() * 31) * sizeMultiplier;
    const trunkRadius = (1.1 + trunkHeight * 0.04) * Math.sqrt(sizeMultiplier);
    appendTransform(
      deadWoodMatrices,
      new Vector3(trunkRadius, trunkHeight, trunkRadius),
      Quaternion.RotationYawPitchRoll(yaw, leanX * 2.5, leanZ * 2.5),
      new Vector3(x, groundHeight + trunkHeight / 2, z),
    );
    const branchCount = 2 + Math.floor(random() * 3);
    for (let branch = 0; branch < branchCount; branch += 1) {
      const branchYaw = yaw + (branch / branchCount) * Math.PI * 2 + random() * 0.5;
      const branchLength = trunkHeight * (0.2 + random() * 0.15);
      appendTransform(
        deadWoodMatrices,
        new Vector3(trunkRadius * 0.42, branchLength, trunkRadius * 0.42),
        Quaternion.RotationYawPitchRoll(branchYaw, 0, 0.9 + random() * 0.28),
        new Vector3(
          x + Math.cos(branchYaw) * branchLength * 0.22,
          groundHeight + trunkHeight * (0.58 + random() * 0.27),
          z + Math.sin(branchYaw) * branchLength * 0.22,
        ),
      );
    }
    terrain.addCollisionObstacle({
      x,
      z,
      radius: trunkRadius,
      minY: groundHeight,
      maxY: groundHeight + trunkHeight,
    });
  };

  const addGrove = (
    centerX: number,
    centerZ: number,
    targetCount: number,
    groveRadius: number,
    typeBias?: "broadleaf" | "conifer" | "dead",
  ): void => {
    let placed = 0;
    for (let attempt = 0; attempt < targetCount * 5 && placed < targetCount; attempt += 1) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * groveRadius;
      const x = centerX + Math.cos(angle) * distance;
      const z = centerZ + Math.sin(angle) * distance;
      if (!canPlaceTree(x, z) || random() > 0.28 + getTreeSuitability(x, z) * 0.78) {
        continue;
      }

      const typeRoll = random();
      const type = typeBias ?? (
        typeRoll < 0.48 ? "broadleaf" : typeRoll < 0.84 ? "conifer" : "dead"
      );
      const giant = random() < 0.045;
      addTree(x, z, type, giant ? 1.7 + random() * 0.65 : 0.72 + random() * 0.7);
      placed += 1;
    }
  };

  addGrove(-7_650, -6_350, 30, 190, "broadleaf");
  addGrove(-6_200, -7_450, 32, 205, "conifer");
  addGrove(-5_500, -5_650, 38, 245);
  addGrove(-2_400, -2_000, 42, 280);
  addGrove(1_100, 1_450, 46, 310);
  addGrove(4_650, 4_100, 34, 260, "dead");

  let generatedGroves = 0;
  for (let attempt = 0; attempt < 1_600 && generatedGroves < 230; attempt += 1) {
    const x = (random() * 2 - 1) * 8_600;
    const z = (random() * 2 - 1) * 8_600;
    if (!canPlaceTree(x, z) || random() > getTreeSuitability(x, z)) {
      continue;
    }

    const typeRoll = random();
    const typeBias =
      typeRoll < 0.36 ? "broadleaf" : typeRoll < 0.64 ? "conifer" : undefined;
    addGrove(
      x,
      z,
      18 + Math.floor(random() * 34),
      105 + random() * 190,
      typeBias,
    );
    generatedGroves += 1;
  }

  for (let attempt = 0; attempt < 650; attempt += 1) {
    const x = (random() * 2 - 1) * 8_650;
    const z = (random() * 2 - 1) * 8_650;
    if (!canPlaceTree(x, z) || random() > 0.35 + getTreeSuitability(x, z) * 0.55) {
      continue;
    }
    addTree(x, z, random() < 0.8 ? "broadleaf" : "dead", 1.45 + random() * 1.1);
  }

  createThinInstancedCylinder(
    scene,
    "tree-trunks",
    trunkMaterial,
    trunkMatrices,
    7,
  );
  createThinInstancedCylinder(
    scene,
    "dead-tree-wood",
    deadWoodMaterial,
    deadWoodMatrices,
    5,
  );
  broadleafMatrices.forEach((matrices, index) => {
    createThinInstancedRocks(
      scene,
      `broadleaf-canopy-${index}`,
      leafMaterials[index],
      matrices,
      index === 2 ? 1 : 2,
    );
  });
  coniferMatrices.forEach((matrices, index) => {
    createThinInstancedCone(
      scene,
      `conifer-foliage-${index}`,
      coniferMaterials[index],
      matrices,
      7 + index,
    );
  });
}

function createMatteMaterial(
  scene: Scene,
  name: string,
  red: number,
  green: number,
  blue: number,
): StandardMaterial {
  const material = new StandardMaterial(name, scene);
  material.diffuseColor.set(red, green, blue);
  material.specularColor.set(0.01, 0.01, 0.01);
  return material;
}

function appendTransform(
  target: number[],
  scale: Vector3,
  rotation: Quaternion,
  position: Vector3,
): void {
  Matrix.Compose(scale, rotation, position).copyToArray(target, target.length);
}

function canPlaceTree(x: number, z: number): boolean {
  return (
    Math.abs(x) < PLAYABLE_HALF_SIZE - 160 &&
    Math.abs(z) < PLAYABLE_HALF_SIZE - 160 &&
    Math.hypot(
      x - PLAYER_START_POSITION.x,
      z - PLAYER_START_POSITION.z,
    ) > 440 &&
    Math.hypot(x - VOLCANO_POSITION.x, z - VOLCANO_POSITION.z) > 3_650 &&
    !isNearMeteorShelter(x, z, 150)
  );
}

function isNearMeteorShelter(x: number, z: number, padding: number): boolean {
  return METEOR_SHELTER_CONFIGURATIONS.some((shelter) =>
    Math.hypot(x - shelter.x, z - shelter.z) < padding * shelter.scale,
  );
}

function isInsideShelterEllipse(
  x: number,
  z: number,
  shelter: MeteorShelterRegion,
  safeInteriorOnly: boolean,
): boolean {
  const deltaX = x - shelter.x;
  const deltaZ = z - shelter.z;
  const rightOffset =
    deltaX * Math.cos(shelter.yaw) - deltaZ * Math.sin(shelter.yaw);
  const forwardOffset =
    deltaX * Math.sin(shelter.yaw) + deltaZ * Math.cos(shelter.yaw);
  const halfWidth = safeInteriorOnly
    ? shelter.safeHalfWidth
    : shelter.roofHalfWidth;
  const halfDepth = safeInteriorOnly
    ? shelter.safeHalfDepth
    : shelter.roofHalfDepth;
  return (
    (rightOffset * rightOffset) / (halfWidth * halfWidth) +
      (forwardOffset * forwardOffset) / (halfDepth * halfDepth) <=
    1
  );
}

function getTreeSuitability(x: number, z: number): number {
  const moisture = fractalNoise(x * 0.0007 - 71, z * 0.0007 + 137, 4);
  const woodland = fractalNoise(x * 0.0011 + 241, z * 0.0011 - 193, 3);
  const rockPenalty = smoothstep(0.58, 0.95, getRockiness(x, z));
  return Math.max(0, moisture * 0.62 + woodland * 0.52 - rockPenalty * 0.72);
}

function createThinInstancedRocks(
  scene: Scene,
  name: string,
  material: StandardMaterial,
  matrices: readonly number[],
  type: number,
): void {
  if (matrices.length === 0) {
    return;
  }
  const rock = MeshBuilder.CreatePolyhedron(name, { type, size: 1 }, scene);
  configureThinInstancedMesh(rock, material, matrices);
}

function createThinInstancedCylinder(
  scene: Scene,
  name: string,
  material: StandardMaterial,
  matrices: readonly number[],
  tessellation: number,
): void {
  if (matrices.length === 0) {
    return;
  }
  const cylinder = MeshBuilder.CreateCylinder(
    name,
    { height: 1, diameter: 2, tessellation },
    scene,
  );
  configureThinInstancedMesh(cylinder, material, matrices);
}

function createThinInstancedCone(
  scene: Scene,
  name: string,
  material: StandardMaterial,
  matrices: readonly number[],
  tessellation: number,
): void {
  if (matrices.length === 0) {
    return;
  }
  const cone = MeshBuilder.CreateCylinder(
    name,
    { height: 1, diameterTop: 0, diameterBottom: 2, tessellation },
    scene,
  );
  configureThinInstancedMesh(cone, material, matrices);
}

function configureThinInstancedMesh(
  mesh: Mesh,
  material: StandardMaterial,
  matrices: readonly number[],
): void {
  mesh.material = material;
  mesh.receiveShadows = true;
  mesh.isPickable = false;
  mesh.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, true);
  mesh.thinInstanceRefreshBoundingInfo(true);
  mesh.freezeWorldMatrix();
}

function getRockiness(x: number, z: number): number {
  const region = 1 - Math.abs(
    fractalNoise(x * 0.00085 + 211, z * 0.00085 - 167, 3) * 2 - 1,
  );
  const height = sampleTerrainHeight(x, z);
  return Math.max(region, smoothstep(25, 115, height));
}

function sampleTerrainHeight(x: number, z: number): number {
  const warpX = (fractalNoise(x * 0.0003 + 17, z * 0.0003 - 31, 3) - 0.5) * 560;
  const warpZ = (fractalNoise(x * 0.0003 - 83, z * 0.0003 + 61, 3) - 0.5) * 560;
  const warpedX = x + warpX;
  const warpedZ = z + warpZ;
  const broad = (fractalNoise(warpedX * 0.00042, warpedZ * 0.00042, 5) - 0.5) * 104;
  const rolling =
    (fractalNoise(warpedX * 0.00125 + 101, warpedZ * 0.00125 - 53, 4) - 0.5) *
    34;
  const rough =
    (fractalNoise(warpedX * 0.0048 - 29, warpedZ * 0.0048 + 73, 3) - 0.5) *
    12;
  let height = broad + rolling + rough;

  const nearbyRockHill =
    1 - smoothstep(140, 680, Math.hypot(x + 6_250, z + 6_050));
  const nearbySoilBasin =
    1 - smoothstep(160, 760, Math.hypot(x + 7_350, z + 6_100));
  height += nearbyRockHill * 32 - nearbySoilBasin * 7;

  const spawnBlend = smoothstep(
    70,
    340,
    Math.hypot(
      x - PLAYER_START_POSITION.x,
      z - PLAYER_START_POSITION.z,
    ),
  );
  height *= spawnBlend;

  const volcanoDistance = Math.hypot(
    x - VOLCANO_POSITION.x,
    z - VOLCANO_POSITION.z,
  );
  const volcanoPlateau = 1 - smoothstep(2_700, 4_100, volcanoDistance);
  height = height * (1 - volcanoPlateau * 0.88) + 34 * volcanoPlateau * 0.88;

  const edgeCoordinate = boundaryCoordinate(x, z);
  const ridgeRise = smoothstep(8_650, 9_850, edgeCoordinate);
  const ridgeFall = 1 - smoothstep(10_350, 11_700, edgeCoordinate);
  const ridgeVariation =
    185 + fractalNoise(x * 0.0008 + 313, z * 0.0008 - 227, 4) * 105;
  height += ridgeRise * ridgeFall * ridgeVariation;
  return height;
}

function boundaryCoordinate(x: number, z: number): number {
  const irregularity =
    (fractalNoise(x * 0.00055 + 419, z * 0.00055 - 337, 3) - 0.5) * 310;
  return Math.max(Math.abs(x), Math.abs(z)) + irregularity;
}

function fractalNoise(x: number, z: number, octaves: number): number {
  let amplitude = 0.5;
  let frequency = 1;
  let value = 0;
  let normalization = 0;

  for (let octave = 0; octave < octaves; octave += 1) {
    value += valueNoise(x * frequency, z * frequency) * amplitude;
    normalization += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }

  return value / normalization;
}

function valueNoise(x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smootherStep(x - x0);
  const tz = smootherStep(z - z0);
  const top = mix(hash2D(x0, z0), hash2D(x0 + 1, z0), tx);
  const bottom = mix(hash2D(x0, z0 + 1), hash2D(x0 + 1, z0 + 1), tx);
  return mix(top, bottom, tz);
}

function hash2D(x: number, z: number): number {
  let hash = Math.imul(x, 374_761_393) + Math.imul(z, 668_265_263);
  hash = Math.imul(hash ^ (hash >>> 13), 1_274_126_177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4_294_967_295;
}

function smootherStep(value: number): number {
  return value * value * value * (value * (value * 6 - 15) + 10);
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const normalized = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return normalized * normalized * (3 - 2 * normalized);
}

function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

function toByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function createRandom(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}
