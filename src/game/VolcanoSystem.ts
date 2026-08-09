import { Ray } from "@babylonjs/core/Culling/ray";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import {
  Matrix,
  Quaternion,
  Vector3,
} from "@babylonjs/core/Maths/math.vector";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { HazardWorld } from "./HazardWorld";
import type { HazardContact } from "./HazardWorld";
import {
  PLAYER_START_POSITION,
  VOLCANO_POSITION,
} from "./Terrain";
import type { TerrainSurface } from "./Terrain";

const VOLCANO_SCALE = 1_000;
const VOLCANO_ROTATION = -2.1;
const PLAYER_APPROACH_DIRECTION = Math.atan2(
  PLAYER_START_POSITION.z - VOLCANO_POSITION.z,
  PLAYER_START_POSITION.x - VOLCANO_POSITION.x,
);
const SKY_COLOR = new Color3(0.37, 0.37, 0.42);
const ASH_SKY_COLOR = new Color3(0.29, 0.26, 0.28);
const BASE_FOG_DENSITY = 0.00003;
const LAVA_FACE_RANGES = [
  [86, 89],
  [122, 133],
  [205, 206],
  [426, 442],
  [450, 451],
  [466, 468],
  [470, 476],
  [481, 521],
] as const;

interface LavaBomb {
  mesh: Mesh;
  velocity: Vector3;
  radius: number;
  hazardId: number;
  coolingSeconds: number;
  landed: boolean;
}

interface LavaGeometry {
  hazardPositions: Float32Array;
  overlay: Mesh;
}

interface FlowConfiguration {
  angle: number;
  length: number;
  startWidth: number;
  endWidth: number;
  phase: number;
}

/** Owns the volcanic landmark, eruptions, lava visuals, and lava contact API. */
export class VolcanoSystem {
  readonly footprintRadius: number;
  private readonly scene: Scene;
  private readonly terrain: TerrainSurface;
  private readonly hazards: HazardWorld;
  private readonly craterPosition: Vector3;
  private readonly lavaTexture: RawTexture;
  private readonly lavaBombMaterial: StandardMaterial;
  private readonly glowLayer: GlowLayer;
  private readonly eruptionLight: PointLight;
  private readonly fireBurst: ParticleSystem;
  private readonly ashBurst: ParticleSystem;
  private readonly cinderBurst: ParticleSystem;
  private readonly lavaBombs: LavaBomb[] = [];
  private eruptionCooldown = 1.4;
  private secondaryBurstCooldown = -1;
  private eruptionGlow = 0;

  private constructor(
    scene: Scene,
    terrain: TerrainSurface,
    footprintRadius: number,
    hazards: HazardWorld,
    craterPosition: Vector3,
    lavaTexture: RawTexture,
    lavaBombMaterial: StandardMaterial,
    glowLayer: GlowLayer,
    eruptionLight: PointLight,
    fireBurst: ParticleSystem,
    ashBurst: ParticleSystem,
    cinderBurst: ParticleSystem,
  ) {
    this.scene = scene;
    this.terrain = terrain;
    this.footprintRadius = footprintRadius;
    this.hazards = hazards;
    this.craterPosition = craterPosition;
    this.lavaTexture = lavaTexture;
    this.lavaBombMaterial = lavaBombMaterial;
    this.glowLayer = glowLayer;
    this.eruptionLight = eruptionLight;
    this.fireBurst = fireBurst;
    this.ashBurst = ashBurst;
    this.cinderBurst = cinderBurst;
  }

  static async create(
    scene: Scene,
    terrain: TerrainSurface,
  ): Promise<VolcanoSystem> {
    const result = await ImportMeshAsync("/models/volcano.glb", scene);
    const volcano = new TransformNode("volcano", scene);
    result.meshes[0].parent = volcano;
    volcano.position.set(VOLCANO_POSITION.x, 0, VOLCANO_POSITION.z);
    volcano.rotation.y = VOLCANO_ROTATION;
    volcano.scaling.setAll(VOLCANO_SCALE);
    forceHierarchyWorldMatrices(volcano, result.meshes);

    const initialBounds = volcano.getHierarchyBoundingVectors();
    const groundHeight = terrain.getHeightAt(
      VOLCANO_POSITION.x,
      VOLCANO_POSITION.z,
    );
    volcano.position.y = groundHeight - initialBounds.min.y;
    forceHierarchyWorldMatrices(volcano, result.meshes);

    const volcanoMeshes = result.meshes.filter(
      (mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0,
    );
    for (const mesh of result.meshes) {
      mesh.applyFog = false;
      mesh.isPickable = volcanoMeshes.includes(mesh as Mesh);
      if (mesh.material) {
        mesh.material.fogEnabled = false;
      }
    }

    const finalBounds = volcano.getHierarchyBoundingVectors();
    const footprintRadius = Math.max(
      finalBounds.max.x - finalBounds.min.x,
      finalBounds.max.z - finalBounds.min.z,
    ) / 2;
    const craterPosition = getCraterPosition(volcanoMeshes[0], finalBounds);
    const hazards = new HazardWorld();
    const lavaTexture = createLavaTexture(scene);
    const lavaMaterial = createLavaMaterial(scene, lavaTexture);
    const glowLayer = new GlowLayer("volcano-lava-glow", scene, {
      mainTextureFixedSize: 256,
      blurKernelSize: 24,
      excludeByDefault: true,
    });
    glowLayer.intensity = 0.5;

    const lavaGeometry = createBakedLavaGeometry(
      scene,
      volcanoMeshes[0],
      lavaMaterial,
    );
    if (lavaGeometry) {
      hazards.add({
        kind: "lava",
        source: "volcano-baked",
        shape: {
          type: "triangle-soup",
          positions: lavaGeometry.hazardPositions,
          thickness: 6,
        },
      });
      glowLayer.addIncludedOnlyMesh(lavaGeometry.overlay);
    }

    const lavaFlowMeshes = createLavaFlows(
      scene,
      terrain,
      volcanoMeshes,
      craterPosition,
      lavaMaterial,
      hazards,
    );
    lavaFlowMeshes.forEach((mesh) => glowLayer.addIncludedOnlyMesh(mesh));
    terrain.addCollisionTriangleSurface(
      createVolcanoCollisionSurface(volcanoMeshes),
    );
    createAshCloudBank(scene, craterPosition);

    const particleTexture = createParticleTexture(scene);
    const continuousAsh = createContinuousAsh(
      scene,
      craterPosition,
      particleTexture,
    );
    continuousAsh.start();
    const ashCanopy = createAshCanopy(
      scene,
      craterPosition,
      particleTexture,
    );
    ashCanopy.start();
    const fireBurst = createFireBurst(scene, craterPosition, particleTexture);
    const ashBurst = createAshBurst(scene, craterPosition, particleTexture);
    const cinderBurst = createCinderBurst(scene, craterPosition, particleTexture);
    fireBurst.start();
    ashBurst.start();
    cinderBurst.start();

    const eruptionLight = new PointLight(
      "volcano-eruption-light",
      craterPosition,
      scene,
    );
    eruptionLight.diffuse = new Color3(1, 0.16, 0.025);
    eruptionLight.specular = new Color3(1, 0.08, 0.01);
    eruptionLight.range = 2_800;
    eruptionLight.intensity = 1.25;

    const lavaBombMaterial = new StandardMaterial(
      "volcanic-bomb-material",
      scene,
    );
    lavaBombMaterial.diffuseColor = new Color3(0.32, 0.035, 0.008);
    lavaBombMaterial.emissiveColor = new Color3(1, 0.11, 0.008);
    lavaBombMaterial.specularColor = Color3.Black();
    lavaBombMaterial.fogEnabled = false;

    return new VolcanoSystem(
      scene,
      terrain,
      footprintRadius,
      hazards,
      craterPosition,
      lavaTexture,
      lavaBombMaterial,
      glowLayer,
      eruptionLight,
      fireBurst,
      ashBurst,
      cinderBurst,
    );
  }

  update(deltaSeconds: number, playerPosition: Vector3): void {
    this.lavaTexture.vOffset -= deltaSeconds * 0.16;
    this.updateAtmosphere(playerPosition);
    this.updateLavaBombs(deltaSeconds);

    this.eruptionCooldown -= deltaSeconds;
    if (this.eruptionCooldown <= 0) {
      this.erupt(false);
      this.eruptionCooldown = 6 + Math.random() * 7;
      this.secondaryBurstCooldown = 0.28 + Math.random() * 0.42;
    }

    if (this.secondaryBurstCooldown > 0) {
      this.secondaryBurstCooldown -= deltaSeconds;
      if (this.secondaryBurstCooldown <= 0) {
        this.erupt(true);
      }
    }

    this.eruptionGlow = Math.max(0, this.eruptionGlow - deltaSeconds * 1.35);
    this.eruptionLight.intensity = 1.25 + this.eruptionGlow * 14;
  }

  getHazardContacts(
    position: Vector3,
    radius: number,
    height: number,
  ): readonly HazardContact[] {
    return this.hazards.queryCapsule(position, radius, height);
  }

  private erupt(secondary: boolean): void {
    this.fireBurst.manualEmitCount = secondary ? 52 : 115;
    this.ashBurst.manualEmitCount = secondary ? 34 : 78;
    this.cinderBurst.manualEmitCount = secondary ? 45 : 95;
    this.eruptionGlow = secondary ? Math.max(this.eruptionGlow, 0.62) : 1;
    this.launchLavaBombs(secondary ? 5 : 12, secondary);
  }

  private launchLavaBombs(count: number, secondary: boolean): void {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const horizontalSpeed =
        (secondary ? 105 : 145) + Math.random() * (secondary ? 170 : 270);
      const verticalSpeed =
        (secondary ? 390 : 520) + Math.random() * (secondary ? 250 : 390);
      const radius = 16 + Math.random() * 30;
      const mesh = MeshBuilder.CreatePolyhedron(
        "volcanic-bomb",
        { type: 1, size: radius },
        this.scene,
      );
      mesh.position.copyFrom(this.craterPosition);
      mesh.position.y += 25 + Math.random() * 35;
      mesh.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI,
      );
      mesh.material = this.lavaBombMaterial;
      mesh.applyFog = false;
      mesh.isPickable = false;
      this.glowLayer.addIncludedOnlyMesh(mesh);
      const hazardId = this.hazards.add({
        kind: "lava",
        source: "volcano-eruption",
        shape: {
          type: "sphere",
          center: mesh.position.clone(),
          radius,
        },
      });
      this.lavaBombs.push({
        mesh,
        velocity: new Vector3(
          Math.cos(angle) * horizontalSpeed,
          verticalSpeed,
          Math.sin(angle) * horizontalSpeed,
        ),
        radius,
        hazardId,
        coolingSeconds: 5 + Math.random() * 3,
        landed: false,
      });
    }
  }

  private updateLavaBombs(deltaSeconds: number): void {
    for (let index = this.lavaBombs.length - 1; index >= 0; index -= 1) {
      const bomb = this.lavaBombs[index];

      if (!bomb.landed) {
        bomb.velocity.y -= 185 * deltaSeconds;
        bomb.mesh.position.addInPlace(bomb.velocity.scale(deltaSeconds));
        bomb.mesh.rotation.x += deltaSeconds * 2.7;
        bomb.mesh.rotation.y += deltaSeconds * 3.4;
        const groundHeight = this.terrain.getHeightAt(
          bomb.mesh.position.x,
          bomb.mesh.position.z,
        );
        if (bomb.mesh.position.y <= groundHeight + bomb.radius * 0.38) {
          bomb.mesh.position.y = groundHeight + bomb.radius * 0.24;
          bomb.mesh.scaling.y = 0.34;
          bomb.velocity.setAll(0);
          bomb.landed = true;
        }
      } else {
        bomb.coolingSeconds -= deltaSeconds;
        bomb.mesh.scaling.x += deltaSeconds * 0.12;
        bomb.mesh.scaling.z += deltaSeconds * 0.12;
        bomb.mesh.visibility = Math.min(1, bomb.coolingSeconds / 1.2);
      }

      this.hazards.update(bomb.hazardId, {
        kind: "lava",
        source: "volcano-eruption",
        shape: {
          type: "sphere",
          center: bomb.mesh.position.clone(),
          radius: bomb.radius * (bomb.landed ? 0.72 : 1),
        },
      });

      if (bomb.landed && bomb.coolingSeconds <= 0) {
        this.hazards.remove(bomb.hazardId);
        this.glowLayer.removeIncludedOnlyMesh(bomb.mesh);
        bomb.mesh.dispose();
        this.lavaBombs.splice(index, 1);
      }
    }
  }

  private updateAtmosphere(playerPosition: Vector3): void {
    const distance = Math.hypot(
      playerPosition.x - VOLCANO_POSITION.x,
      playerPosition.z - VOLCANO_POSITION.z,
    );
    const ashInfluence = 1 - smoothstep(3_800, 8_500, distance);
    const blend = ashInfluence * 0.82;
    this.scene.clearColor.r = SKY_COLOR.r * (1 - blend) + ASH_SKY_COLOR.r * blend;
    this.scene.clearColor.g = SKY_COLOR.g * (1 - blend) + ASH_SKY_COLOR.g * blend;
    this.scene.clearColor.b = SKY_COLOR.b * (1 - blend) + ASH_SKY_COLOR.b * blend;
    this.scene.fogColor.r = this.scene.clearColor.r;
    this.scene.fogColor.g = this.scene.clearColor.g;
    this.scene.fogColor.b = this.scene.clearColor.b;
    this.scene.fogDensity = BASE_FOG_DENSITY + ashInfluence * 0.000055;
  }
}

function createBakedLavaGeometry(
  scene: Scene,
  sourceMesh: Mesh | undefined,
  material: StandardMaterial,
): LavaGeometry | undefined {
  if (!sourceMesh) {
    return undefined;
  }

  const positions = sourceMesh.getVerticesData(VertexBuffer.PositionKind);
  const normals = sourceMesh.getVerticesData(VertexBuffer.NormalKind);
  const indices = sourceMesh.getIndices();
  if (
    !positions ||
    !normals ||
    !indices ||
    sourceMesh.getTotalVertices() !== 1_188 ||
    indices.length !== 1_566
  ) {
    return undefined;
  }

  const worldMatrix = sourceMesh.computeWorldMatrix(true);
  const overlayPositions: number[] = [];
  const overlayNormals: number[] = [];
  const overlayUvs: number[] = [];
  const overlayIndices: number[] = [];
  const hazardPositions: number[] = [];
  let overlayVertex = 0;

  for (const [minimumFace, maximumFace] of LAVA_FACE_RANGES) {
    for (let face = minimumFace; face <= maximumFace; face += 1) {
      for (let corner = 0; corner < 3; corner += 1) {
        const vertexIndex = Number(indices[face * 3 + corner]);
        const offset = vertexIndex * 3;
        const localPosition = new Vector3(
          positions[offset],
          positions[offset + 1],
          positions[offset + 2],
        );
        const localNormal = new Vector3(
          normals[offset],
          normals[offset + 1],
          normals[offset + 2],
        );
        const worldPosition = Vector3.TransformCoordinates(
          localPosition,
          worldMatrix,
        );
        const worldNormal = Vector3.TransformNormal(localNormal, worldMatrix)
          .normalize();
        hazardPositions.push(
          worldPosition.x,
          worldPosition.y,
          worldPosition.z,
        );
        worldPosition.addInPlace(worldNormal.scale(4.5));
        overlayPositions.push(
          worldPosition.x,
          worldPosition.y,
          worldPosition.z,
        );
        overlayNormals.push(worldNormal.x, worldNormal.y, worldNormal.z);
        overlayUvs.push(
          localPosition.x * 2.1 + localPosition.z * 0.55,
          (0.58 - localPosition.y) * 4.2 + localPosition.z * 0.5,
        );
        overlayIndices.push(overlayVertex);
        overlayVertex += 1;
      }
    }
  }

  const overlay = new Mesh("baked-volcano-lava", scene);
  const vertexData = new VertexData();
  vertexData.positions = overlayPositions;
  vertexData.normals = overlayNormals;
  vertexData.uvs = overlayUvs;
  vertexData.indices = overlayIndices;
  vertexData.applyToMesh(overlay);
  overlay.material = material;
  overlay.applyFog = false;
  overlay.isPickable = false;
  overlay.alwaysSelectAsActiveMesh = true;
  return {
    hazardPositions: new Float32Array(hazardPositions),
    overlay,
  };
}

function createLavaFlows(
  scene: Scene,
  terrain: TerrainSurface,
  volcanoMeshes: readonly Mesh[],
  craterPosition: Vector3,
  lavaMaterial: StandardMaterial,
  hazards: HazardWorld,
): Mesh[] {
  const configurations: readonly FlowConfiguration[] = [
    {
      angle: PLAYER_APPROACH_DIRECTION,
      length: 3_350,
      startWidth: 42,
      endWidth: 155,
      phase: 0.3,
    },
    {
      angle: -Math.PI / 2.18,
      length: 2_750,
      startWidth: 32,
      endWidth: 112,
      phase: 2.1,
    },
    {
      angle: -Math.PI * 0.97,
      length: 2_450,
      startWidth: 28,
      endWidth: 92,
      phase: 4.4,
    },
  ];
  const flowMeshes: Mesh[] = [];
  const meshSet = new Set<AbstractMesh>(volcanoMeshes);

  configurations.forEach((configuration, flowIndex) => {
    const centers: Vector3[] = [];
    const widths: number[] = [];
    const directionX = Math.cos(configuration.angle);
    const directionZ = Math.sin(configuration.angle);
    const perpendicularX = -directionZ;
    const perpendicularZ = directionX;
    const pointCount = 32;

    for (let pointIndex = 0; pointIndex < pointCount; pointIndex += 1) {
      const ratio = pointIndex / (pointCount - 1);
      const distance = 45 + configuration.length * ratio;
      const meander =
        Math.sin(ratio * Math.PI * 5 + configuration.phase) *
        (20 + ratio * 135);
      const x =
        craterPosition.x + directionX * distance + perpendicularX * meander;
      const z =
        craterPosition.z + directionZ * distance + perpendicularZ * meander;
      const pickedHeight = pickVolcanoSurfaceHeight(
        scene,
        meshSet,
        x,
        z,
        craterPosition.y,
      );
      const terrainHeight = terrain.getHeightAt(x, z);
      const previousHeight = centers.at(-1)?.y ?? craterPosition.y;
      const height =
        pickedHeight ?? Math.max(terrainHeight + 7, previousHeight - 125);
      centers.push(new Vector3(x, height + 7, z));
      widths.push(
        configuration.startWidth * (1 - ratio) +
          configuration.endWidth * ratio,
      );
    }

    const leftPath: Vector3[] = [];
    const rightPath: Vector3[] = [];
    centers.forEach((center, index) => {
      const halfWidth = widths[index] / 2;
      leftPath.push(
        new Vector3(
          center.x + perpendicularX * halfWidth,
          center.y,
          center.z + perpendicularZ * halfWidth,
        ),
      );
      rightPath.push(
        new Vector3(
          center.x - perpendicularX * halfWidth,
          center.y,
          center.z - perpendicularZ * halfWidth,
        ),
      );
    });

    const ribbon = MeshBuilder.CreateRibbon(
      `volcano-lava-flow-${flowIndex}`,
      {
        pathArray: [leftPath, rightPath],
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene,
    );
    ribbon.material = lavaMaterial;
    ribbon.applyFog = false;
    ribbon.isPickable = false;
    ribbon.alwaysSelectAsActiveMesh = true;
    flowMeshes.push(ribbon);

    for (let segment = 0; segment < centers.length - 1; segment += 1) {
      hazards.add({
        kind: "lava",
        source: "volcano-flow",
        shape: {
          type: "capsule",
          start: centers[segment],
          end: centers[segment + 1],
          radius: (widths[segment] + widths[segment + 1]) * 0.22,
        },
      });
    }
  });

  return flowMeshes;
}

function pickVolcanoSurfaceHeight(
  scene: Scene,
  volcanoMeshes: ReadonlySet<AbstractMesh>,
  x: number,
  z: number,
  craterHeight: number,
): number | undefined {
  const ray = new Ray(
    new Vector3(x, craterHeight + 420, z),
    Vector3.Down(),
    4_500,
  );
  const pick = scene.pickWithRay(
    ray,
    (mesh) => volcanoMeshes.has(mesh),
    false,
  );
  return pick?.hit && pick.pickedPoint ? pick.pickedPoint.y : undefined;
}

function createVolcanoCollisionSurface(
  meshes: readonly Mesh[],
): Float32Array {
  const worldPositions: number[] = [];

  for (const mesh of meshes) {
    const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getIndices();
    if (!positions || !indices) {
      continue;
    }

    const worldMatrix = mesh.computeWorldMatrix(true);
    for (let indexOffset = 0; indexOffset < indices.length; indexOffset += 3) {
      for (let corner = 0; corner < 3; corner += 1) {
        const vertexOffset = Number(indices[indexOffset + corner]) * 3;
        const worldPosition = Vector3.TransformCoordinates(
          new Vector3(
            positions[vertexOffset],
            positions[vertexOffset + 1],
            positions[vertexOffset + 2],
          ),
          worldMatrix,
        );
        worldPositions.push(worldPosition.x, worldPosition.y, worldPosition.z);
      }
    }
  }

  return new Float32Array(worldPositions);
}

function createLavaTexture(scene: Scene): RawTexture {
  const width = 64;
  const height = 128;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const wave =
        Math.sin(x * 0.42 + y * 0.19) * 0.5 +
        Math.sin(x * 0.13 - y * 0.31) * 0.28 +
        Math.cos(x * 0.71 + y * 0.08) * 0.18;
      const crack = Math.abs(Math.sin(x * 0.17 + y * 0.34 + wave * 2.8));
      const heat = Math.max(
        0,
        Math.min(1, 0.2 + wave * 0.17 + Math.pow(crack, 4) * 0.82),
      );
      const offset = (y * width + x) * 4;
      pixels[offset] = Math.round(58 + heat * 197);
      pixels[offset + 1] = Math.round(5 + heat * 116);
      pixels[offset + 2] = Math.round(1 + heat * 10);
      pixels[offset + 3] = 255;
    }
  }
  const texture = RawTexture.CreateRGBATexture(
    pixels,
    width,
    height,
    scene,
    true,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
  );
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = 2.4;
  texture.vScale = 5.8;
  return texture;
}

function createLavaMaterial(
  scene: Scene,
  texture: RawTexture,
): StandardMaterial {
  const material = new StandardMaterial("flowing-lava-material", scene);
  material.diffuseTexture = texture;
  material.emissiveTexture = texture;
  material.diffuseColor = new Color3(0.58, 0.055, 0.004);
  material.emissiveColor = new Color3(0.82, 0.12, 0.006);
  material.specularColor = Color3.Black();
  material.alpha = 0.82;
  material.disableLighting = true;
  material.backFaceCulling = false;
  material.fogEnabled = false;
  material.zOffset = -2;
  return material;
}

function createParticleTexture(scene: Scene): RawTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const normalizedX = (x + 0.5) / size * 2 - 1;
      const normalizedY = (y + 0.5) / size * 2 - 1;
      const distance = Math.hypot(normalizedX, normalizedY);
      const alpha = Math.max(0, Math.min(1, 1 - distance));
      const softened = alpha * alpha * (3 - 2 * alpha);
      const offset = (y * size + x) * 4;
      pixels[offset] = 255;
      pixels[offset + 1] = 255;
      pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(softened * 255);
    }
  }
  return RawTexture.CreateRGBATexture(
    pixels,
    size,
    size,
    scene,
    true,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
  );
}

function createContinuousAsh(
  scene: Scene,
  crater: Vector3,
  texture: RawTexture,
): ParticleSystem {
  const system = new ParticleSystem("continuous-volcanic-ash", 260, scene);
  system.particleTexture = texture;
  system.emitter = crater.clone();
  system.minEmitBox = new Vector3(-120, -10, -120);
  system.maxEmitBox = new Vector3(120, 35, 120);
  system.direction1 = new Vector3(-0.24, 0.85, -0.18);
  system.direction2 = new Vector3(0.42, 1.1, 0.34);
  system.minEmitPower = 34;
  system.maxEmitPower = 82;
  system.minLifeTime = 18;
  system.maxLifeTime = 30;
  system.minSize = 170;
  system.maxSize = 520;
  system.emitRate = 8;
  system.gravity = new Vector3(8, 7, -5);
  system.color1 = new Color4(0.24, 0.23, 0.22, 0.62);
  system.color2 = new Color4(0.39, 0.37, 0.35, 0.48);
  system.colorDead = new Color4(0.32, 0.31, 0.3, 0);
  system.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  system.applyFog = false;
  return system;
}

function createAshCanopy(
  scene: Scene,
  crater: Vector3,
  texture: RawTexture,
): ParticleSystem {
  const system = new ParticleSystem("volcanic-ash-canopy", 170, scene);
  system.particleTexture = texture;
  system.emitter = new Vector3(crater.x, crater.y + 650, crater.z);
  system.minEmitBox = new Vector3(-550, -120, -400);
  system.maxEmitBox = new Vector3(550, 180, 400);
  system.direction1 = new Vector3(-0.4, 0.16, -0.16);
  system.direction2 = new Vector3(0.72, 0.34, 0.48);
  system.minEmitPower = 18;
  system.maxEmitPower = 42;
  system.minLifeTime = 30;
  system.maxLifeTime = 52;
  system.minSize = 480;
  system.maxSize = 1_050;
  system.emitRate = 3.4;
  system.gravity = new Vector3(5, 1.2, -3);
  system.color1 = new Color4(0.3, 0.29, 0.28, 0.34);
  system.color2 = new Color4(0.43, 0.42, 0.4, 0.27);
  system.colorDead = new Color4(0.35, 0.34, 0.33, 0);
  system.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  system.applyFog = false;
  return system;
}

function createFireBurst(
  scene: Scene,
  crater: Vector3,
  texture: RawTexture,
): ParticleSystem {
  const system = new ParticleSystem("volcanic-fire-burst", 180, scene);
  system.particleTexture = texture;
  system.emitter = crater.clone();
  system.direction1 = new Vector3(-0.45, 0.8, -0.45);
  system.direction2 = new Vector3(0.45, 1.25, 0.45);
  system.minEmitPower = 430;
  system.maxEmitPower = 870;
  system.minLifeTime = 2.2;
  system.maxLifeTime = 4.8;
  system.minSize = 34;
  system.maxSize = 145;
  system.emitRate = 0;
  system.gravity = new Vector3(0, -120, 0);
  system.color1 = new Color4(1, 0.42, 0.025, 1);
  system.color2 = new Color4(1, 0.055, 0.002, 0.92);
  system.colorDead = new Color4(0.22, 0.015, 0, 0);
  system.blendMode = ParticleSystem.BLENDMODE_ADD;
  system.applyFog = false;
  return system;
}

function createAshBurst(
  scene: Scene,
  crater: Vector3,
  texture: RawTexture,
): ParticleSystem {
  const system = new ParticleSystem("volcanic-ash-burst", 140, scene);
  system.particleTexture = texture;
  system.emitter = new Vector3(crater.x, crater.y + 35, crater.z);
  system.direction1 = new Vector3(-0.6, 0.55, -0.6);
  system.direction2 = new Vector3(0.6, 1.08, 0.6);
  system.minEmitPower = 170;
  system.maxEmitPower = 390;
  system.minLifeTime = 7;
  system.maxLifeTime = 15;
  system.minSize = 120;
  system.maxSize = 410;
  system.emitRate = 0;
  system.gravity = new Vector3(7, 6, -4);
  system.color1 = new Color4(0.17, 0.16, 0.15, 0.72);
  system.color2 = new Color4(0.42, 0.39, 0.36, 0.48);
  system.colorDead = new Color4(0.36, 0.35, 0.34, 0);
  system.blendMode = ParticleSystem.BLENDMODE_STANDARD;
  system.applyFog = false;
  return system;
}

function createCinderBurst(
  scene: Scene,
  crater: Vector3,
  texture: RawTexture,
): ParticleSystem {
  const system = new ParticleSystem("volcanic-cinder-burst", 120, scene);
  system.particleTexture = texture;
  system.emitter = new Vector3(crater.x, crater.y + 15, crater.z);
  system.direction1 = new Vector3(-0.55, 0.72, -0.55);
  system.direction2 = new Vector3(0.55, 1.18, 0.55);
  system.minEmitPower = 320;
  system.maxEmitPower = 720;
  system.minLifeTime = 2.5;
  system.maxLifeTime = 5.5;
  system.minSize = 9;
  system.maxSize = 31;
  system.emitRate = 0;
  system.gravity = new Vector3(0, -145, 0);
  system.color1 = new Color4(1, 0.47, 0.035, 1);
  system.color2 = new Color4(1, 0.08, 0.004, 0.92);
  system.colorDead = new Color4(0.3, 0.015, 0, 0);
  system.blendMode = ParticleSystem.BLENDMODE_ADD;
  system.applyFog = false;
  return system;
}

function createAshCloudBank(scene: Scene, crater: Vector3): void {
  const material = new StandardMaterial("distant-ash-cloud-material", scene);
  material.diffuseColor = new Color3(0.31, 0.3, 0.29);
  material.emissiveColor = new Color3(0.075, 0.072, 0.07);
  material.specularColor = Color3.Black();
  material.alpha = 0.28;
  material.backFaceCulling = false;
  material.fogEnabled = false;

  const cloud = MeshBuilder.CreateSphere(
    "distant-ash-cloud-bank",
    { diameter: 2, segments: 6 },
    scene,
  );
  const matrices: number[] = [];
  const random = createRandom(0xa54c10ad);
  for (let index = 0; index < 46; index += 1) {
    const angle = random() * Math.PI * 2;
    const distance = 250 + Math.sqrt(random()) * 2_650;
    const width = 380 + random() * 720;
    const matrix = Matrix.Compose(
      new Vector3(width, 180 + random() * 360, width * (0.75 + random() * 0.5)),
      Quaternion.RotationYawPitchRoll(random() * Math.PI, 0, 0),
      new Vector3(
        crater.x + Math.cos(angle) * distance + random() * 650,
        crater.y + 420 + random() * 1_850,
        crater.z + Math.sin(angle) * distance - random() * 420,
      ),
    );
    matrix.copyToArray(matrices, matrices.length);
  }
  cloud.material = material;
  cloud.applyFog = false;
  cloud.isPickable = false;
  cloud.thinInstanceSetBuffer("matrix", new Float32Array(matrices), 16, true);
  cloud.thinInstanceRefreshBoundingInfo(true);
  cloud.alwaysSelectAsActiveMesh = true;
  cloud.freezeWorldMatrix();
}

function getCraterPosition(mesh: Mesh | undefined, bounds: { min: Vector3; max: Vector3 }): Vector3 {
  if (!mesh) {
    return new Vector3(
      (bounds.min.x + bounds.max.x) / 2,
      bounds.max.y + 42,
      (bounds.min.z + bounds.max.z) / 2,
    );
  }
  const localCrater = new Vector3(0.014826, 0.49497, 0.07002);
  const crater = Vector3.TransformCoordinates(
    localCrater,
    mesh.computeWorldMatrix(true),
  );
  crater.y += 42;
  return crater;
}

function forceHierarchyWorldMatrices(
  root: TransformNode,
  meshes: readonly AbstractMesh[],
): void {
  root.computeWorldMatrix(true);
  meshes.forEach((mesh) => mesh.computeWorldMatrix(true));
}

function smoothstep(minimum: number, maximum: number, value: number): number {
  const amount = Math.max(
    0,
    Math.min(1, (value - minimum) / (maximum - minimum)),
  );
  return amount * amount * (3 - 2 * amount);
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}
