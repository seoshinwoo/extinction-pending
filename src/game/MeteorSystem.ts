import { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { Scene } from "@babylonjs/core/scene";
import { Sprite } from "@babylonjs/core/Sprites/sprite";
import { SpriteManager } from "@babylonjs/core/Sprites/spriteManager";
import "@babylonjs/loaders/glTF";
import type { TerrainSurface } from "./Terrain";

const MAX_METEORS = 150;
const WORLD_METEOR_COUNT = 120;
const NEARBY_METEOR_COUNT = MAX_METEORS - WORLD_METEOR_COUNT;
const METEOR_SIZE_MULTIPLIER = 2;
const MAP_EDGE_PADDING = 24 * METEOR_SIZE_MULTIPLIER;

const FALL_HEIGHT = 800;
const MIN_FALL_SPEED = 90;
const MAX_FALL_SPEED = 130;
const NEARBY_SPAWN_MIN_DISTANCE = 240;
const NEARBY_SPAWN_MAX_DISTANCE = 1_000;

const FULL_VISUAL_ACTIVATION_DISTANCE = 1_200;
const FULL_VISUAL_DEACTIVATION_DISTANCE = 1_500;
const COLLISION_ACTIVATION_DISTANCE = 220;
const COLLISION_DEACTIVATION_DISTANCE = 300;
const DEBRIS_CREATION_DISTANCE = 450;
const MAX_DEBRIS = 84;
const LANDING_MARKER_RADIUS = 8 * METEOR_SIZE_MULTIPLIER;
const LANDING_MARKER_HEIGHT_OFFSET = 0.5 * METEOR_SIZE_MULTIPLIER;
const LANDING_MARKER_SAMPLE_COUNT = 48;
const LANDING_MARKER_SAMPLE_RADII = [
  LANDING_MARKER_RADIUS * 0.5,
  LANDING_MARKER_RADIUS,
] as const;
const METEOR_VISUAL_WOBBLE = 0.24;
const METEOR_SURFACE_FIRE_CAPACITY = 700;
const METEOR_FIRE_TRAIL_CAPACITY = 1_200;
const METEOR_SMOKE_TRAIL_CAPACITY = 1_500;
const METEOR_EMBER_TRAIL_CAPACITY = 1_000;
const METEOR_TAIL_COMPRESSION_START = 16;
const METEOR_TAIL_VERTICAL_SCALE = 0.42;
const FLAME_SHEET_FRAME_COUNT = 8;
const FLAME_SHEET_CELL_WIDTH = 64;
const FLAME_SHEET_CELL_HEIGHT = 128;

const FULL_VISUAL_ACTIVATION_DISTANCE_SQUARED =
  FULL_VISUAL_ACTIVATION_DISTANCE * FULL_VISUAL_ACTIVATION_DISTANCE;
const FULL_VISUAL_DEACTIVATION_DISTANCE_SQUARED =
  FULL_VISUAL_DEACTIVATION_DISTANCE * FULL_VISUAL_DEACTIVATION_DISTANCE;
const COLLISION_ACTIVATION_DISTANCE_SQUARED =
  COLLISION_ACTIVATION_DISTANCE * COLLISION_ACTIVATION_DISTANCE;
const COLLISION_DEACTIVATION_DISTANCE_SQUARED =
  COLLISION_DEACTIVATION_DISTANCE * COLLISION_DEACTIVATION_DISTANCE;
const DEBRIS_CREATION_DISTANCE_SQUARED =
  DEBRIS_CREATION_DISTANCE * DEBRIS_CREATION_DISTANCE;

type MeteorSpawnRegion = "world" | "nearby";

interface MeteorVisual {
  root: TransformNode;
  shadowMarker: Mesh;
  shadowCasters: readonly AbstractMesh[];
  outerFlame: Sprite;
  innerFlame: Sprite;
}

interface Meteor {
  position: Vector3;
  rotation: Vector3;
  fallSpeed: number;
  spinSpeed: Vector3;
  impactHeight: number;
  markerHeight: number;
  effectTime: number;
  effectPhase: number;
  spawnRegion: MeteorSpawnRegion;
  visual?: MeteorVisual;
  collisionId?: number;
  landed: boolean;
}

interface Debris {
  mesh: Mesh;
  velocity: Vector3;
  spinSpeed: Vector3;
  remainingSeconds: number;
}

interface ImpactFlash {
  mesh: Mesh;
  lifetime: number;
  remainingSeconds: number;
}

/** Simulates meteors map-wide while reserving expensive effects for nearby ones. */
export class MeteorSystem {
  private readonly meteors: Meteor[] = [];
  private readonly debris: Debris[] = [];
  private readonly impactFlashes: ImpactFlash[] = [];
  private readonly scene: Scene;
  private readonly shadows: ShadowGenerator;
  private readonly meteorAsset: AssetContainer;
  private readonly terrain: TerrainSurface;
  private readonly activeFirePositions: Vector3[] = [];
  private readonly meteorMaterials: readonly PBRMaterial[];
  private readonly fireParticleTexture: RawTexture;
  private readonly smokeParticleTexture: RawTexture;
  private readonly emberParticleTexture: RawTexture;
  private readonly flameSheetTexture: RawTexture;
  private readonly flameSpriteManager: SpriteManager;
  private readonly surfaceFire: ParticleSystem;
  private readonly fireTrail: ParticleSystem;
  private readonly smokeTrail: ParticleSystem;
  private readonly emberTrail: ParticleSystem;
  private readonly debrisMaterial: StandardMaterial;
  private readonly shadowMaterial: StandardMaterial;
  private readonly impactFlashMaterial: StandardMaterial;
  private firePositionCursor = 0;
  private fireTime = 0;
  private initialized = false;

  private constructor(
    scene: Scene,
    shadows: ShadowGenerator,
    meteorAsset: AssetContainer,
    terrain: TerrainSurface,
  ) {
    this.scene = scene;
    this.shadows = shadows;
    this.meteorAsset = meteorAsset;
    this.terrain = terrain;

    this.meteorMaterials = meteorAsset.materials.filter(
      (material): material is PBRMaterial => material instanceof PBRMaterial,
    );
    for (const material of this.meteorMaterials) {
      material.emissiveColor = new Color3(0.34, 0.035, 0.004);
      material.emissiveIntensity = 0.72;
    }

    this.fireParticleTexture = createFireParticleTexture(scene);
    this.smokeParticleTexture = createSmokeParticleTexture(scene);
    this.emberParticleTexture = createEmberParticleTexture(scene);
    this.flameSheetTexture = createAnimatedFlameTexture(scene);
    this.flameSpriteManager = createFlameSpriteManager(
      scene,
      this.flameSheetTexture,
    );
    this.surfaceFire = this.createSharedSurfaceFire();
    this.fireTrail = this.createSharedFireTrail();
    this.smokeTrail = this.createSharedSmokeTrail();
    this.emberTrail = this.createSharedEmberTrail();
    this.surfaceFire.start();
    this.fireTrail.start();
    this.smokeTrail.start();
    this.emberTrail.start();

    this.debrisMaterial = new StandardMaterial("meteor-debris", scene);
    this.debrisMaterial.diffuseColor = new Color3(0.24, 0.07, 0.025);
    this.debrisMaterial.emissiveColor = new Color3(0.55, 0.055, 0.008);
    this.debrisMaterial.specularColor = Color3.Black();

    this.shadowMaterial = new StandardMaterial("meteor-shadow-marker", scene);
    this.shadowMaterial.diffuseColor = Color3.Black();
    this.shadowMaterial.specularColor = Color3.Black();
    this.shadowMaterial.alpha = 0.48;
    this.shadowMaterial.disableLighting = true;

    this.impactFlashMaterial = new StandardMaterial(
      "meteor-impact-flash",
      scene,
    );
    this.impactFlashMaterial.diffuseColor = new Color3(0.95, 0.13, 0.015);
    this.impactFlashMaterial.emissiveColor = new Color3(1, 0.18, 0.015);
    this.impactFlashMaterial.specularColor = Color3.Black();
    this.impactFlashMaterial.alpha = 0.72;
    this.impactFlashMaterial.disableLighting = true;
  }

  static async create(
    scene: Scene,
    shadows: ShadowGenerator,
    terrain: TerrainSurface,
  ): Promise<MeteorSystem> {
    const meteorAsset = await LoadAssetContainerAsync(
      "/models/commet.glb",
      scene,
    );
    shortenMeteorTailGeometry(meteorAsset);
    return new MeteorSystem(scene, shadows, meteorAsset, terrain);
  }

  update(deltaSeconds: number, playerPosition: Vector3): void {
    const simulationDelta = Math.min(deltaSeconds, 0.1);
    this.fireTime += simulationDelta;
    this.updateMeteorMaterialFlicker();
    this.updateDebris(simulationDelta);
    this.updateImpactFlashes(simulationDelta);
    this.activeFirePositions.length = 0;

    if (!this.initialized) {
      this.initializeMeteorField(playerPosition);
    }

    const respawnRegions: MeteorSpawnRegion[] = [];

    for (let index = this.meteors.length - 1; index >= 0; index -= 1) {
      const meteor = this.meteors[index];

      // Keep an impact collider alive through the following player update.
      if (meteor.landed) {
        this.disposeMeteor(meteor);
        this.meteors.splice(index, 1);
        respawnRegions.push(meteor.spawnRegion);
        continue;
      }

      meteor.position.y -= meteor.fallSpeed * simulationDelta;
      meteor.effectTime += simulationDelta;
      meteor.rotation.x += meteor.spinSpeed.x * simulationDelta;
      meteor.rotation.y += meteor.spinSpeed.y * simulationDelta;
      meteor.rotation.z += meteor.spinSpeed.z * simulationDelta;

      const distanceSquared = horizontalDistanceSquared(
        meteor.position,
        playerPosition,
      );

      if (meteor.position.y <= meteor.impactHeight) {
        meteor.position.y = meteor.impactHeight;
        this.updateCollisionState(meteor, distanceSquared);
        this.landMeteor(meteor, distanceSquared);
        continue;
      }

      this.updateVisualState(meteor, distanceSquared);
      this.updateCollisionState(meteor, distanceSquared);
    }

    for (const region of respawnRegions) {
      this.spawnMeteor(region, playerPosition);
    }

    const activeFireCount = this.activeFirePositions.length;
    this.surfaceFire.emitRate = Math.min(1_200, activeFireCount * 40);
    this.fireTrail.emitRate = Math.min(1_000, activeFireCount * 34);
    this.smokeTrail.emitRate = Math.min(900, activeFireCount * 28);
    this.emberTrail.emitRate = Math.min(900, activeFireCount * 30);
  }

  private initializeMeteorField(playerPosition: Vector3): void {
    for (let index = 0; index < WORLD_METEOR_COUNT; index += 1) {
      this.spawnMeteor(
        "world",
        playerPosition,
        0.15 + Math.random() * 0.85,
      );
    }

    for (let index = 0; index < NEARBY_METEOR_COUNT; index += 1) {
      this.spawnMeteor(
        "nearby",
        playerPosition,
        0.15 + Math.random() * 0.85,
      );
    }

    this.initialized = true;
  }

  private spawnMeteor(
    spawnRegion: MeteorSpawnRegion,
    playerPosition: Vector3,
    heightFraction = 1,
  ): void {
    if (this.meteors.length >= MAX_METEORS) {
      return;
    }

    const landingPosition =
      spawnRegion === "world"
        ? this.getWorldLandingPosition()
        : this.getNearbyLandingPosition(playerPosition);
    const impactHeight = this.terrain.getMeteorImpactHeightAt(
      landingPosition.x,
      landingPosition.z,
    );
    const markerHeight = this.getLandingMarkerHeight(
      landingPosition.x,
      landingPosition.z,
      impactHeight,
    );
    const position = new Vector3(
      landingPosition.x,
      impactHeight + FALL_HEIGHT * heightFraction,
      landingPosition.z,
    );

    this.meteors.push({
      position,
      rotation: new Vector3(
        randomSignedRange(0.08, 0.16),
        Math.random() * Math.PI * 2,
        randomSignedRange(0.08, 0.16),
      ),
      fallSpeed:
        MIN_FALL_SPEED + Math.random() * (MAX_FALL_SPEED - MIN_FALL_SPEED),
      spinSpeed: new Vector3(
        randomSignedRange(0.08, 0.22),
        randomSignedRange(0.6, 1.2),
        randomSignedRange(0.08, 0.22),
      ),
      impactHeight,
      markerHeight,
      effectTime: Math.random() * 4,
      effectPhase: Math.random() * Math.PI * 2,
      spawnRegion,
      landed: false,
    });
  }

  private getWorldLandingPosition(): { x: number; z: number } {
    const extent = this.terrain.playableHalfExtent - MAP_EDGE_PADDING;
    return {
      x: -extent + Math.random() * extent * 2,
      z: -extent + Math.random() * extent * 2,
    };
  }

  private getNearbyLandingPosition(
    playerPosition: Vector3,
  ): { x: number; z: number } {
    const extent = this.terrain.playableHalfExtent - MAP_EDGE_PADDING;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance =
        NEARBY_SPAWN_MIN_DISTANCE +
        Math.random() *
          (NEARBY_SPAWN_MAX_DISTANCE - NEARBY_SPAWN_MIN_DISTANCE);
      const x = playerPosition.x + Math.cos(angle) * distance;
      const z = playerPosition.z + Math.sin(angle) * distance;

      if (Math.abs(x) <= extent && Math.abs(z) <= extent) {
        return { x, z };
      }
    }

    return {
      x: clamp(playerPosition.x, -extent, extent),
      z: clamp(playerPosition.z, -extent, extent),
    };
  }

  private getLandingMarkerHeight(
    x: number,
    z: number,
    impactHeight: number,
  ): number {
    let highestSurface = impactHeight;

    for (const radius of LANDING_MARKER_SAMPLE_RADII) {
      for (let index = 0; index < LANDING_MARKER_SAMPLE_COUNT; index += 1) {
        const angle = (index / LANDING_MARKER_SAMPLE_COUNT) * Math.PI * 2;
        const sampleHeight = this.terrain.getMeteorImpactHeightAt(
          x + Math.cos(angle) * radius,
          z + Math.sin(angle) * radius,
        );
        highestSurface = Math.max(highestSurface, sampleHeight);
      }
    }

    return highestSurface + LANDING_MARKER_HEIGHT_OFFSET;
  }

  private updateVisualState(
    meteor: Meteor,
    distanceSquared: number,
  ): void {
    if (
      !meteor.visual &&
      distanceSquared <= FULL_VISUAL_ACTIVATION_DISTANCE_SQUARED
    ) {
      this.activateFullVisual(meteor);
    } else if (
      meteor.visual &&
      distanceSquared > FULL_VISUAL_DEACTIVATION_DISTANCE_SQUARED
    ) {
      this.deactivateFullVisual(meteor);
    }

    if (meteor.visual) {
      this.syncMeteorVisual(meteor);
    }
  }

  private activateFullVisual(meteor: Meteor): void {
    const entries = this.meteorAsset.instantiateModelsToScene();
    const root = entries.rootNodes[0] as TransformNode;
    root.name = "meteor";
    root.position.copyFrom(meteor.position);
    root.rotation.copyFrom(meteor.rotation);
    root.scaling.setAll(0.7 * METEOR_SIZE_MULTIPLIER);

    const shadowMarker = MeshBuilder.CreateDisc(
      "meteor-landing-shadow",
      { radius: LANDING_MARKER_RADIUS, tessellation: 72 },
      this.scene,
    );
    shadowMarker.rotation.x = Math.PI / 2;
    shadowMarker.position.set(
      meteor.position.x,
      meteor.markerHeight,
      meteor.position.z,
    );
    shadowMarker.material = this.shadowMaterial;
    shadowMarker.isPickable = false;

    const shadowCasters = root.getChildMeshes();
    shadowCasters.forEach((mesh) => this.shadows.addShadowCaster(mesh));
    const outerFlame = new Sprite(
      "meteor-outer-flame",
      this.flameSpriteManager,
    );
    outerFlame.width = 26;
    outerFlame.height = 28;
    outerFlame.color = new Color4(1, 0.58, 0.25, 0.62);
    outerFlame.isPickable = false;

    const innerFlame = new Sprite(
      "meteor-inner-flame",
      this.flameSpriteManager,
    );
    innerFlame.width = 18;
    innerFlame.height = 20;
    innerFlame.color = new Color4(1, 0.92, 0.5, 0.76);
    innerFlame.isPickable = false;

    meteor.visual = {
      root,
      shadowMarker,
      shadowCasters,
      outerFlame,
      innerFlame,
    };
  }

  private deactivateFullVisual(meteor: Meteor): void {
    if (!meteor.visual) {
      return;
    }

    meteor.visual.shadowCasters.forEach((mesh) =>
      this.shadows.removeShadowCaster(mesh),
    );
    meteor.visual.outerFlame.dispose();
    meteor.visual.innerFlame.dispose();
    meteor.visual.root.dispose();
    meteor.visual.shadowMarker.dispose();
    meteor.visual = undefined;
  }

  private syncMeteorVisual(meteor: Meteor): void {
    if (!meteor.visual) {
      return;
    }

    const phase = meteor.effectPhase;
    const time = meteor.effectTime;
    const wobbleX =
      Math.sin(time * 11.5 + phase) * METEOR_VISUAL_WOBBLE +
      Math.sin(time * 23 + phase * 0.7) * 0.08;
    const wobbleZ =
      Math.cos(time * 10.2 + phase * 1.3) * METEOR_VISUAL_WOBBLE +
      Math.sin(time * 19.5 + phase) * 0.08;
    const wobbleY = Math.sin(time * 16 + phase) * 0.06;

    meteor.visual.root.position.set(
      meteor.position.x + wobbleX,
      meteor.position.y + wobbleY,
      meteor.position.z + wobbleZ,
    );
    meteor.visual.root.rotation.set(
      meteor.rotation.x + Math.sin(time * 5.2 + phase) * 0.12,
      meteor.rotation.y + Math.cos(time * 4.4 + phase) * 0.16,
      meteor.rotation.z + Math.sin(time * 6.1 + phase * 0.8) * 0.12,
    );

    const rootPosition = meteor.visual.root.position;
    const outerPulse =
      1 +
      Math.sin(time * 17 + phase) * 0.1 +
      Math.sin(time * 29 + phase * 0.6) * 0.055;
    meteor.visual.outerFlame.position.set(
      rootPosition.x +
        Math.sin(time * 19 + phase) * 1.2 * METEOR_SIZE_MULTIPLIER,
      rootPosition.y + 14 + Math.sin(time * 14 + phase) * 0.65,
      rootPosition.z +
        Math.cos(time * 21 + phase) * 1.2 * METEOR_SIZE_MULTIPLIER,
    );
    meteor.visual.outerFlame.width = 26 * outerPulse;
    meteor.visual.outerFlame.height =
      28 * (1 + Math.sin(time * 13 + phase) * 0.04);
    meteor.visual.outerFlame.angle = Math.sin(time * 9 + phase) * 0.09;
    meteor.visual.outerFlame.cellIndex =
      Math.floor(time * 15 + phase * 2.4) % FLAME_SHEET_FRAME_COUNT;
    meteor.visual.outerFlame.color.a =
      0.52 + Math.sin(time * 23 + phase * 1.4) * 0.1;

    const innerPulse =
      1 +
      Math.sin(time * 25 + phase * 1.7) * 0.12 +
      Math.cos(time * 37 + phase) * 0.04;
    meteor.visual.innerFlame.position.set(
      rootPosition.x +
        Math.cos(time * 27 + phase) * 0.75 * METEOR_SIZE_MULTIPLIER,
      rootPosition.y + 10 + Math.sin(time * 20 + phase) * 0.5,
      rootPosition.z +
        Math.sin(time * 24 + phase) * 0.75 * METEOR_SIZE_MULTIPLIER,
    );
    meteor.visual.innerFlame.width = 18 * innerPulse;
    meteor.visual.innerFlame.height =
      20 * (1 + Math.cos(time * 19 + phase) * 0.035);
    meteor.visual.innerFlame.angle = -Math.sin(time * 12 + phase) * 0.065;
    meteor.visual.innerFlame.cellIndex =
      (Math.floor(time * 19 + phase * 3.1) + 3) % FLAME_SHEET_FRAME_COUNT;
    meteor.visual.innerFlame.color.a =
      0.68 + Math.sin(time * 31 + phase) * 0.08;

    this.activeFirePositions.push(meteor.visual.root.position);
  }

  private updateMeteorMaterialFlicker(): void {
    const flicker =
      Math.sin(this.fireTime * 18) * 0.2 +
      Math.sin(this.fireTime * 31.7) * 0.12 +
      Math.sin(this.fireTime * 47.3) * 0.06;
    for (const material of this.meteorMaterials) {
      material.emissiveIntensity = 0.78 + flicker * 0.32;
    }
  }

  private createSharedSurfaceFire(): ParticleSystem {
    const system = new ParticleSystem(
      "meteor-surface-fire",
      METEOR_SURFACE_FIRE_CAPACITY,
      this.scene,
    );
    system.particleTexture = this.fireParticleTexture;
    system.emitter = Vector3.Zero();
    system.startPositionFunction = (
      _worldMatrix,
      positionToUpdate,
      _particle,
      _isLocal,
    ) => {
      const source = this.getNextActiveFirePosition();
      if (!source) {
        positionToUpdate.set(0, -100_000, 0);
        return;
      }

      const angle = Math.random() * Math.PI * 2;
      const radius =
        Math.sqrt(Math.random()) * 5.4 * METEOR_SIZE_MULTIPLIER;
      positionToUpdate.set(
        source.x + Math.cos(angle) * radius,
        source.y + (2 + Math.random() * 22) * METEOR_SIZE_MULTIPLIER,
        source.z + Math.sin(angle) * radius,
      );
    };
    system.startDirectionFunction = (
      _worldMatrix,
      directionToUpdate,
      _particle,
      _isLocal,
    ) => {
      directionToUpdate
        .set(
          (Math.random() - 0.5) * 0.75,
          0.9 + Math.random() * 0.55,
          (Math.random() - 0.5) * 0.75,
        )
        .normalize();
    };
    system.minEmitPower = 8;
    system.maxEmitPower = 20;
    system.minLifeTime = 0.16;
    system.maxLifeTime = 0.34;
    system.minSize = 3.8 * METEOR_SIZE_MULTIPLIER;
    system.maxSize = 8 * METEOR_SIZE_MULTIPLIER;
    system.emitRate = 0;
    system.gravity = new Vector3(0, 8, 0);
    system.minInitialRotation = 0;
    system.maxInitialRotation = Math.PI * 2;
    system.minAngularSpeed = -5;
    system.maxAngularSpeed = 5;
    system.blendMode = ParticleSystem.BLENDMODE_ADD;
    system.applyFog = true;
    system.addColorGradient(0, new Color4(1, 0.98, 0.58, 1));
    system.addColorGradient(0.18, new Color4(1, 0.62, 0.08, 1));
    system.addColorGradient(0.58, new Color4(1, 0.16, 0.008, 0.82));
    system.addColorGradient(1, new Color4(0.28, 0.008, 0, 0));
    system.addSizeGradient(0, 2.5, 4);
    system.addSizeGradient(0.3, 6, 10);
    system.addSizeGradient(1, 0.4, 1);
    return system;
  }

  private createSharedFireTrail(): ParticleSystem {
    const system = new ParticleSystem(
      "meteor-fire-trail",
      METEOR_FIRE_TRAIL_CAPACITY,
      this.scene,
    );
    system.particleTexture = this.fireParticleTexture;
    system.emitter = Vector3.Zero();
    system.startPositionFunction = (
      _worldMatrix,
      positionToUpdate,
      _particle,
      _isLocal,
    ) => {
      const source = this.getNextActiveFirePosition();
      if (!source) {
        positionToUpdate.set(0, -100_000, 0);
        return;
      }
      positionToUpdate.set(
        source.x +
          (Math.random() - 0.5) * 4.6 * METEOR_SIZE_MULTIPLIER,
        source.y + (10 + Math.random() * 22) * METEOR_SIZE_MULTIPLIER,
        source.z +
          (Math.random() - 0.5) * 4.6 * METEOR_SIZE_MULTIPLIER,
      );
    };
    system.startDirectionFunction = (
      _worldMatrix,
      directionToUpdate,
      _particle,
      _isLocal,
    ) => {
      directionToUpdate
        .set(
          (Math.random() - 0.5) * 0.32,
          0.82 + Math.random() * 0.34,
          (Math.random() - 0.5) * 0.32,
        )
        .normalize();
    };
    system.minEmitPower = 14;
    system.maxEmitPower = 30;
    system.minLifeTime = 0.6;
    system.maxLifeTime = 1.05;
    system.minSize = 5.5 * METEOR_SIZE_MULTIPLIER;
    system.maxSize = 13 * METEOR_SIZE_MULTIPLIER;
    system.emitRate = 0;
    system.gravity = new Vector3(0, 5, 0);
    system.minInitialRotation = 0;
    system.maxInitialRotation = Math.PI * 2;
    system.minAngularSpeed = -3;
    system.maxAngularSpeed = 3;
    system.blendMode = ParticleSystem.BLENDMODE_ADD;
    system.applyFog = true;
    system.addColorGradient(0, new Color4(1, 0.76, 0.16, 1));
    system.addColorGradient(0.22, new Color4(1, 0.28, 0.012, 1));
    system.addColorGradient(0.62, new Color4(0.82, 0.035, 0.004, 0.86));
    system.addColorGradient(1, new Color4(0.12, 0.004, 0, 0));
    system.addSizeGradient(0, 4, 7);
    system.addSizeGradient(0.3, 8, 14);
    system.addSizeGradient(1, 0.8, 2);
    return system;
  }

  private createSharedSmokeTrail(): ParticleSystem {
    const system = new ParticleSystem(
      "meteor-smoke-trail",
      METEOR_SMOKE_TRAIL_CAPACITY,
      this.scene,
    );
    system.particleTexture = this.smokeParticleTexture;
    system.emitter = Vector3.Zero();
    system.startPositionFunction = (
      _worldMatrix,
      positionToUpdate,
      _particle,
      _isLocal,
    ) => {
      const source = this.getNextActiveFirePosition();
      if (!source) {
        positionToUpdate.set(0, -100_000, 0);
        return;
      }

      positionToUpdate.set(
        source.x + (Math.random() - 0.5) * 6 * METEOR_SIZE_MULTIPLIER,
        source.y + 28 + Math.random() * 30,
        source.z + (Math.random() - 0.5) * 6 * METEOR_SIZE_MULTIPLIER,
      );
    };
    system.startDirectionFunction = (
      _worldMatrix,
      directionToUpdate,
      _particle,
      _isLocal,
    ) => {
      directionToUpdate
        .set(
          (Math.random() - 0.5) * 1.35,
          0.2 + Math.random() * 0.35,
          (Math.random() - 0.5) * 1.35,
        )
        .normalize();
    };
    system.minEmitPower = 5;
    system.maxEmitPower = 13;
    system.minLifeTime = 1.8;
    system.maxLifeTime = 3.2;
    system.minSize = 28;
    system.maxSize = 42;
    system.emitRate = 0;
    system.gravity = new Vector3(0, 2, 0);
    system.minInitialRotation = 0;
    system.maxInitialRotation = Math.PI * 2;
    system.minAngularSpeed = -1.2;
    system.maxAngularSpeed = 1.2;
    system.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    system.applyFog = false;
    system.addColorGradient(0, new Color4(0.075, 0.064, 0.062, 0.94));
    system.addColorGradient(0.18, new Color4(0.03, 0.031, 0.036, 0.84));
    system.addColorGradient(0.68, new Color4(0.016, 0.018, 0.024, 0.6));
    system.addColorGradient(1, new Color4(0.035, 0.038, 0.045, 0));
    system.addSizeGradient(0, 28, 42);
    system.addSizeGradient(0.35, 46, 68);
    system.addSizeGradient(1, 64, 92);
    return system;
  }

  private createSharedEmberTrail(): ParticleSystem {
    const system = new ParticleSystem(
      "meteor-ember-trail",
      METEOR_EMBER_TRAIL_CAPACITY,
      this.scene,
    );
    system.particleTexture = this.emberParticleTexture;
    system.emitter = Vector3.Zero();
    system.startPositionFunction = (
      _worldMatrix,
      positionToUpdate,
      _particle,
      _isLocal,
    ) => {
      const source = this.getNextActiveFirePosition();
      if (!source) {
        positionToUpdate.set(0, -100_000, 0);
        return;
      }
      positionToUpdate.set(
        source.x + (Math.random() - 0.5) * 8 * METEOR_SIZE_MULTIPLIER,
        source.y + 4 + Math.random() * 50,
        source.z + (Math.random() - 0.5) * 8 * METEOR_SIZE_MULTIPLIER,
      );
    };
    system.startDirectionFunction = (
      _worldMatrix,
      directionToUpdate,
      _particle,
      _isLocal,
    ) => {
      directionToUpdate
        .set(
          (Math.random() - 0.5) * 1.8,
          -0.15 + Math.random() * 0.9,
          (Math.random() - 0.5) * 1.8,
        )
        .normalize();
    };
    system.minEmitPower = 22;
    system.maxEmitPower = 48;
    system.minLifeTime = 0.8;
    system.maxLifeTime = 1.55;
    system.minSize = 9;
    system.maxSize = 18;
    system.emitRate = 0;
    system.gravity = new Vector3(0, -22, 0);
    system.minInitialRotation = 0;
    system.maxInitialRotation = Math.PI * 2;
    system.minAngularSpeed = -5;
    system.maxAngularSpeed = 5;
    system.minScaleX = 0.45;
    system.maxScaleX = 0.75;
    system.minScaleY = 1.25;
    system.maxScaleY = 1.8;
    system.blendMode = ParticleSystem.BLENDMODE_ADD;
    system.applyFog = false;
    system.addColorGradient(0, new Color4(1, 1, 0.68, 1));
    system.addColorGradient(0.38, new Color4(1, 0.38, 0.015, 1));
    system.addColorGradient(0.78, new Color4(0.9, 0.055, 0.002, 0.88));
    system.addColorGradient(1, new Color4(0.2, 0.004, 0, 0));
    system.addSizeGradient(0, 8, 13);
    system.addSizeGradient(0.62, 6, 10);
    system.addSizeGradient(1, 0.7, 1.8);
    return system;
  }

  private getNextActiveFirePosition(): Vector3 | undefined {
    if (this.activeFirePositions.length === 0) {
      return undefined;
    }

    const source =
      this.activeFirePositions[
        this.firePositionCursor % this.activeFirePositions.length
      ];
    this.firePositionCursor += 1;
    return source;
  }

  private updateCollisionState(
    meteor: Meteor,
    distanceSquared: number,
  ): void {
    if (
      meteor.collisionId === undefined &&
      distanceSquared <= COLLISION_ACTIVATION_DISTANCE_SQUARED
    ) {
      meteor.collisionId = this.terrain.addCollisionObstacle(
        this.getCollisionObstacle(meteor),
      );
      return;
    }

    if (
      meteor.collisionId !== undefined &&
      distanceSquared > COLLISION_DEACTIVATION_DISTANCE_SQUARED
    ) {
      this.terrain.removeCollisionObstacle(meteor.collisionId);
      meteor.collisionId = undefined;
      return;
    }

    if (meteor.collisionId !== undefined) {
      this.terrain.updateCollisionObstacle(
        meteor.collisionId,
        this.getCollisionObstacle(meteor),
      );
    }
  }

  private getCollisionObstacle(meteor: Meteor) {
    return {
      x: meteor.position.x,
      z: meteor.position.z,
      radius: 10 * METEOR_SIZE_MULTIPLIER,
      minY: meteor.position.y - 9 * METEOR_SIZE_MULTIPLIER,
      maxY: meteor.position.y + 32 * METEOR_SIZE_MULTIPLIER,
    };
  }

  private landMeteor(
    meteor: Meteor,
    distanceSquared: number,
  ): void {
    meteor.landed = true;
    this.deactivateFullVisual(meteor);
    this.createImpactFlash(meteor.position);

    if (distanceSquared <= DEBRIS_CREATION_DISTANCE_SQUARED) {
      this.createDebrisBurst(meteor.position);
    }
  }

  private disposeMeteor(meteor: Meteor): void {
    if (meteor.collisionId !== undefined) {
      this.terrain.removeCollisionObstacle(meteor.collisionId);
      meteor.collisionId = undefined;
    }
    this.deactivateFullVisual(meteor);
  }

  private createImpactFlash(impactPosition: Vector3): void {
    const lifetime = 0.42;
    const flash = MeshBuilder.CreateDisc(
      "meteor-impact-flash",
      {
        radius: 12 * METEOR_SIZE_MULTIPLIER,
        tessellation: 24,
      },
      this.scene,
    );
    flash.rotation.x = Math.PI / 2;
    flash.position.set(
      impactPosition.x,
      impactPosition.y + 0.08 * METEOR_SIZE_MULTIPLIER,
      impactPosition.z,
    );
    flash.scaling.setAll(0.35);
    flash.material = this.impactFlashMaterial;
    flash.isPickable = false;

    this.impactFlashes.push({
      mesh: flash,
      lifetime,
      remainingSeconds: lifetime,
    });
  }

  private updateImpactFlashes(deltaSeconds: number): void {
    for (
      let index = this.impactFlashes.length - 1;
      index >= 0;
      index -= 1
    ) {
      const flash = this.impactFlashes[index];
      flash.remainingSeconds -= deltaSeconds;
      const progress = 1 - flash.remainingSeconds / flash.lifetime;
      flash.mesh.scaling.setAll(0.35 + progress * 1.65);
      flash.mesh.visibility = Math.max(
        0,
        flash.remainingSeconds / flash.lifetime,
      );

      if (flash.remainingSeconds <= 0) {
        flash.mesh.dispose();
        this.impactFlashes.splice(index, 1);
      }
    }
  }

  private createDebrisBurst(impactPosition: Vector3): void {
    const fragmentCount = 14;

    for (
      let index = 0;
      index < fragmentCount && this.debris.length < MAX_DEBRIS;
      index += 1
    ) {
      const angle = Math.random() * Math.PI * 2;
      const horizontalSpeed = 11 + Math.random() * 18;
      const lifetime = 0.9 + Math.random() * 0.65;
      const fragment = MeshBuilder.CreatePolyhedron(
        "meteor-debris",
        { type: 1, size: 1 },
        this.scene,
      );
      fragment.position.set(
        impactPosition.x +
          Math.cos(angle) * 2 * METEOR_SIZE_MULTIPLIER,
        impactPosition.y +
          (1 + Math.random() * 2.5) * METEOR_SIZE_MULTIPLIER,
        impactPosition.z +
          Math.sin(angle) * 2 * METEOR_SIZE_MULTIPLIER,
      );
      fragment.scaling.set(
        (0.45 + Math.random() * 0.9) * METEOR_SIZE_MULTIPLIER,
        (0.35 + Math.random() * 0.7) * METEOR_SIZE_MULTIPLIER,
        (0.45 + Math.random() * 0.9) * METEOR_SIZE_MULTIPLIER,
      );
      fragment.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI,
      );
      fragment.material = this.debrisMaterial;
      fragment.isPickable = false;

      this.debris.push({
        mesh: fragment,
        velocity: new Vector3(
          Math.cos(angle) * horizontalSpeed,
          12 + Math.random() * 17,
          Math.sin(angle) * horizontalSpeed,
        ),
        spinSpeed: new Vector3(
          5 + Math.random() * 8,
          5 + Math.random() * 8,
          5 + Math.random() * 8,
        ),
        remainingSeconds: lifetime,
      });
    }
  }

  private updateDebris(deltaSeconds: number): void {
    for (let index = this.debris.length - 1; index >= 0; index -= 1) {
      const fragment = this.debris[index];
      fragment.remainingSeconds -= deltaSeconds;
      fragment.velocity.y -= 38 * deltaSeconds;
      fragment.mesh.position.addInPlace(fragment.velocity.scale(deltaSeconds));
      fragment.mesh.rotation.addInPlace(fragment.spinSpeed.scale(deltaSeconds));
      fragment.mesh.visibility = Math.min(1, fragment.remainingSeconds / 0.35);

      if (fragment.remainingSeconds <= 0) {
        fragment.mesh.dispose();
        this.debris.splice(index, 1);
      }
    }
  }
}

function shortenMeteorTailGeometry(asset: AssetContainer): void {
  for (const mesh of asset.meshes) {
    if (!(mesh instanceof Mesh)) {
      continue;
    }

    const positions = mesh.getVerticesData(
      VertexBuffer.PositionKind,
      true,
      true,
    );
    const indices = mesh.getIndices();
    if (!positions || !indices) {
      continue;
    }

    for (let index = 1; index < positions.length; index += 3) {
      const height = positions[index];
      if (height > METEOR_TAIL_COMPRESSION_START) {
        positions[index] =
          METEOR_TAIL_COMPRESSION_START +
          (height - METEOR_TAIL_COMPRESSION_START) *
            METEOR_TAIL_VERTICAL_SCALE;
      }
    }

    const normals = new Float32Array(positions.length);
    VertexData.ComputeNormals(positions, indices, normals);
    mesh.setVerticesData(VertexBuffer.PositionKind, positions, false);
    mesh.setVerticesData(VertexBuffer.NormalKind, normals, false);
    mesh.refreshBoundingInfo();
  }
}

function createFlameSpriteManager(
  scene: Scene,
  texture: RawTexture,
): SpriteManager {
  const manager = new SpriteManager(
    "meteor-animated-flames",
    "",
    MAX_METEORS * 2,
    {
      width: FLAME_SHEET_CELL_WIDTH,
      height: FLAME_SHEET_CELL_HEIGHT,
    },
    scene,
    0.01,
    Texture.BILINEAR_SAMPLINGMODE,
  );
  manager.texture = texture;
  manager.isPickable = false;
  manager.fogEnabled = true;
  manager.disableDepthWrite = true;
  manager.blendMode = Constants.ALPHA_ADD;
  return manager;
}

function createAnimatedFlameTexture(scene: Scene): RawTexture {
  const width = FLAME_SHEET_CELL_WIDTH * FLAME_SHEET_FRAME_COUNT;
  const height = FLAME_SHEET_CELL_HEIGHT;
  const pixels = new Uint8Array(width * height * 4);

  for (let frame = 0; frame < FLAME_SHEET_FRAME_COUNT; frame += 1) {
    const phase = (frame / FLAME_SHEET_FRAME_COUNT) * Math.PI * 2;

    for (let y = 0; y < height; y += 1) {
      const vertical = (y + 0.5) / height;
      const tipFade = clamp(vertical / 0.085, 0, 1);
      const baseProgress = clamp((vertical - 0.94) / 0.06, 0, 1);
      const baseFade = 1 - baseProgress * baseProgress * (3 - 2 * baseProgress);
      const taper = 0.1 + Math.pow(vertical, 0.62) * 0.78;

      for (let x = 0; x < FLAME_SHEET_CELL_WIDTH; x += 1) {
        const horizontal = ((x + 0.5) / FLAME_SHEET_CELL_WIDTH) * 2 - 1;
        const upperMotion = Math.pow(1 - vertical, 1.35);
        const center =
          Math.sin(phase + vertical * 7.2) * 0.18 * upperMotion +
          Math.sin(phase * 1.7 - vertical * 12.5) * 0.055;
        const edgeMotion =
          Math.sin(horizontal * 8 + vertical * 17 - phase * 2.1) * 0.055 +
          Math.sin(horizontal * 17 - vertical * 9 + phase * 1.3) * 0.025;
        const normalizedDistance =
          Math.abs(horizontal - center) / Math.max(0.04, taper + edgeMotion);
        const edge = clamp((1 - normalizedDistance) / 0.3, 0, 1);
        const mainAlpha = edge * edge * (3 - 2 * edge);

        const sideProgress = clamp((vertical - 0.14) / 0.86, 0, 1);
        const leftCenter = -0.34 + Math.sin(phase * 1.3 + vertical * 9) * 0.08;
        const rightCenter = 0.36 + Math.cos(phase * 1.6 - vertical * 8) * 0.075;
        const sideTaper = 0.035 + Math.pow(sideProgress, 0.72) * 0.34;
        const leftEdge = clamp(
          (1 - Math.abs(horizontal - leftCenter) / sideTaper) / 0.34,
          0,
          1,
        );
        const rightEdge = clamp(
          (1 - Math.abs(horizontal - rightCenter) / sideTaper) / 0.34,
          0,
          1,
        );
        const sideAlpha = Math.max(leftEdge, rightEdge) * sideProgress * 0.72;
        const alpha =
          Math.max(mainAlpha, sideAlpha) * tipFade * baseFade;

        const core = clamp(1 - normalizedDistance * 1.42, 0, 1);
        const baseHeat = Math.pow(vertical, 0.58);
        const green = 48 + 180 * core * baseHeat + 42 * baseHeat;
        const blue = 2 + 78 * core * baseHeat * baseHeat;
        const pixelX = frame * FLAME_SHEET_CELL_WIDTH + x;
        const offset = (y * width + pixelX) * 4;
        pixels[offset] = 255;
        pixels[offset + 1] = Math.round(clamp(green, 0, 255));
        pixels[offset + 2] = Math.round(clamp(blue, 0, 255));
        pixels[offset + 3] = Math.round(alpha * 255);
      }
    }
  }

  return RawTexture.CreateRGBATexture(
    pixels,
    width,
    height,
    scene,
    true,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
  );
}

function createFireParticleTexture(scene: Scene): RawTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const normalizedX = ((x + 0.5) / size) * 2 - 1;
      const normalizedY = ((y + 0.5) / size) * 2 - 1;
      const angle = Math.atan2(normalizedY, normalizedX);
      const unevenEdge =
        1 + Math.sin(angle * 5) * 0.055 + Math.sin(angle * 11) * 0.025;
      const distance =
        Math.hypot(normalizedX, normalizedY) / unevenEdge;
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

function createSmokeParticleTexture(scene: Scene): RawTexture {
  const size = 96;
  const pixels = new Uint8Array(size * size * 4);
  const lobes = [
    { x: 0, y: 0, radiusX: 0.7, radiusY: 0.64, density: 1 },
    { x: -0.34, y: -0.08, radiusX: 0.48, radiusY: 0.44, density: 0.82 },
    { x: 0.35, y: -0.12, radiusX: 0.5, radiusY: 0.5, density: 0.78 },
    { x: -0.18, y: 0.34, radiusX: 0.52, radiusY: 0.4, density: 0.68 },
    { x: 0.24, y: 0.32, radiusX: 0.55, radiusY: 0.42, density: 0.72 },
  ] as const;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const normalizedX = ((x + 0.5) / size) * 2 - 1;
      const normalizedY = ((y + 0.5) / size) * 2 - 1;
      let cloud = 0;

      for (const lobe of lobes) {
        const distance = Math.hypot(
          (normalizedX - lobe.x) / lobe.radiusX,
          (normalizedY - lobe.y) / lobe.radiusY,
        );
        const edge = clamp(1 - distance, 0, 1);
        const softened = edge * edge * (3 - 2 * edge);
        cloud = Math.max(cloud, softened * lobe.density);
      }

      const breakup = clamp(
        0.82 +
          Math.sin(normalizedX * 17 + normalizedY * 11) * 0.1 +
          Math.sin(normalizedX * 31 - normalizedY * 23) * 0.06,
        0.58,
        1,
      );
      const alpha = clamp(Math.pow(cloud, 0.82) * breakup, 0, 1);
      const offset = (y * size + x) * 4;
      pixels[offset] = 255;
      pixels[offset + 1] = 255;
      pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(alpha * 255);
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

function createEmberParticleTexture(scene: Scene): RawTexture {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const normalizedX = ((x + 0.5) / size) * 2 - 1;
      const normalizedY = ((y + 0.5) / size) * 2 - 1;
      const coreDistance = Math.hypot(
        normalizedX / 0.22,
        normalizedY / 0.58,
      );
      const haloDistance = Math.hypot(
        normalizedX / 0.52,
        normalizedY / 0.88,
      );
      const core = clamp(1 - coreDistance, 0, 1);
      const halo = clamp(1 - haloDistance, 0, 1);
      const alpha = clamp(core * 0.95 + halo * halo * 0.52, 0, 1);
      const offset = (y * size + x) * 4;
      pixels[offset] = 255;
      pixels[offset + 1] = 255;
      pixels[offset + 2] = 255;
      pixels[offset + 3] = Math.round(alpha * 255);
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

function horizontalDistanceSquared(
  first: Readonly<Vector3>,
  second: Readonly<Vector3>,
): number {
  const deltaX = first.x - second.x;
  const deltaZ = first.z - second.z;
  return deltaX * deltaX + deltaZ * deltaZ;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function randomSignedRange(minimum: number, maximum: number): number {
  const magnitude = minimum + Math.random() * (maximum - minimum);
  return Math.random() < 0.5 ? -magnitude : magnitude;
}
