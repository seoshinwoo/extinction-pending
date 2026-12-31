import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import type { Scene } from "@babylonjs/core/scene";
import { HotRockFactory, ImpactBursts, orientTrail, type HotRock } from "./HotRock";
import { extractWorldCollisionSurface } from "../../MeshCollisionSurface";
import { TERRAIN_GRID_STEP, type TerrainSurface } from "../../Terrain";
import { gameAudio } from "../../GameAudio";

// Match the world-wide density of the original map at its reduced area.
const WORLD_METEOR_COUNT = 68;
const NEARBY_METEOR_COUNT = 30;
const MAX_METEORS = WORLD_METEOR_COUNT + NEARBY_METEOR_COUNT;
const METEOR_SIZE_MULTIPLIER = 2;
const MAP_EDGE_PADDING = 24 * METEOR_SIZE_MULTIPLIER;

const FALL_HEIGHT = 800;
const MIN_FALL_SPEED = 90;
const MAX_FALL_SPEED = 130;
const METEOR_FALL_SPEED_MULTIPLIER = 1.5;
const NEARBY_SPAWN_MIN_DISTANCE = 240;
const NEARBY_SPAWN_MAX_DISTANCE = 1_000;

const FULL_VISUAL_ACTIVATION_DISTANCE = 1_200;
const FULL_VISUAL_DEACTIVATION_DISTANCE = 1_500;
const COLLISION_ACTIVATION_DISTANCE = 220;
const COLLISION_DEACTIVATION_DISTANCE = 300;

const LANDING_MARKER_RADIUS = 8 * METEOR_SIZE_MULTIPLIER;
const CORE_RADIUS = 6.25 * METEOR_SIZE_MULTIPLIER;
const FULL_VISUAL_ACTIVATION_DISTANCE_SQUARED =
  FULL_VISUAL_ACTIVATION_DISTANCE * FULL_VISUAL_ACTIVATION_DISTANCE;
const FULL_VISUAL_DEACTIVATION_DISTANCE_SQUARED =
  FULL_VISUAL_DEACTIVATION_DISTANCE * FULL_VISUAL_DEACTIVATION_DISTANCE;
const COLLISION_ACTIVATION_DISTANCE_SQUARED =
  COLLISION_ACTIVATION_DISTANCE * COLLISION_ACTIVATION_DISTANCE;
const COLLISION_DEACTIVATION_DISTANCE_SQUARED =
  COLLISION_DEACTIVATION_DISTANCE * COLLISION_DEACTIVATION_DISTANCE;

type MeteorSpawnRegion = "world" | "nearby";
interface MeteorVisual extends HotRock {
  marker: Mesh;
}

interface Meteor {
  position: Vector3;
  landing: Vector3;
  direction: Vector3;
  rotation: Vector3;
  fallSpeed: number;
  spinSpeed: Vector3;
  remaining: number;
  spawnRegion: MeteorSpawnRegion;
  visual?: MeteorVisual;
  surfaceCollisionId?: number;
  collisionSurface?: Float32Array;
  landed: boolean;
}

export class MeteorSystem {
  private readonly meteors: Meteor[] = [];
  private readonly scene: Scene;
  private readonly shadows: ShadowGenerator;
  private readonly terrain: TerrainSurface;
  private readonly rocks: HotRockFactory;
  private readonly bursts: ImpactBursts;
  private readonly warning: ShaderMaterial;
  private readonly ripples: Mesh[] = [];
  private initialized = false;

  private constructor(scene: Scene, shadows: ShadowGenerator, terrain: TerrainSurface) {
    this.scene = scene;
    this.shadows = shadows;
    this.terrain = terrain;
    this.rocks = new HotRockFactory(scene, "meteor");
    this.bursts = new ImpactBursts(scene);
    this.warning = createMarkerMaterial(scene);
  }
  static async create(
    scene: Scene,
    shadows: ShadowGenerator,
    terrain: TerrainSurface,
  ): Promise<MeteorSystem> {
    return new MeteorSystem(scene, shadows, terrain);
  }

  update(deltaSeconds: number, playerPosition: Vector3): void {
    const simulationDelta = Math.min(deltaSeconds, 0.1);
    this.rocks.update(simulationDelta);
    this.bursts.update(simulationDelta);
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const ring = this.ripples[i];
      ring.metadata.phase += simulationDelta / 0.48;
      if (ring.metadata.phase >= 1) {
        ring.dispose();
        this.ripples.splice(i, 1);
      }
    }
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

      // A quadratic fall keeps the original flight duration while building
      // speed. The marker stays fixed on the destination, including roofs.
      meteor.remaining = Math.max(
        0,
        meteor.remaining - (simulationDelta * meteor.fallSpeed) / FALL_HEIGHT,
      );
      const height = FALL_HEIGHT * meteor.remaining * (1.26 - 0.26 * meteor.remaining);
      meteor.position.copyFrom(meteor.landing);
      meteor.direction.scaleAndAddToRef(-height, meteor.position);
      meteor.spinSpeed.scaleAndAddToRef(simulationDelta, meteor.rotation);
      const distanceSquared = horizontalDistanceSquared(meteor.position, playerPosition);
      this.updateVisualState(meteor, distanceSquared);
      this.updateCollisionState(meteor, distanceSquared);
      if (meteor.remaining === 0) this.landMeteor(meteor);
    }
    for (const region of respawnRegions) this.spawnMeteor(region, playerPosition);
  }

  private initializeMeteorField(playerPosition: Vector3): void {
    for (let index = 0; index < WORLD_METEOR_COUNT; index += 1) {
      this.spawnMeteor("world", playerPosition, 0.15 + Math.random() * 0.85);
    }

    for (let index = 0; index < NEARBY_METEOR_COUNT; index += 1) {
      this.spawnMeteor("nearby", playerPosition, 0.15 + Math.random() * 0.85);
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
    const impactHeight = this.terrain.getMeteorImpactHeightAt(landingPosition.x, landingPosition.z);

    const angle = Math.random() * Math.PI * 2;
    const slant = 0.15 + Math.random() * 0.16;
    const direction = new Vector3(Math.cos(angle) * slant, -1, Math.sin(angle) * slant);
    const landing = new Vector3(landingPosition.x, impactHeight, landingPosition.z);
    this.meteors.push({
      position: landing.clone(),
      landing,
      direction,
      remaining: heightFraction,
      rotation: new Vector3(Math.random() * Math.PI, Math.random() * Math.PI * 2, 0),
      fallSpeed:
        (MIN_FALL_SPEED + Math.random() * (MAX_FALL_SPEED - MIN_FALL_SPEED)) *
        METEOR_FALL_SPEED_MULTIPLIER,
      spinSpeed: new Vector3(
        randomSignedRange(1.1, 2.2),
        randomSignedRange(0.7, 1.5),
        randomSignedRange(0.5, 1.6),
      ),
      spawnRegion,
      landed: false,
    });
  }

  private getWorldLandingPosition(): { x: number; z: number } {
    const { minX, maxX, minZ, maxZ } = this.terrain.playableBounds;
    return {
      x: minX + MAP_EDGE_PADDING + Math.random() * (maxX - minX - MAP_EDGE_PADDING * 2),
      z: minZ + MAP_EDGE_PADDING + Math.random() * (maxZ - minZ - MAP_EDGE_PADDING * 2),
    };
  }

  private getNearbyLandingPosition(playerPosition: Vector3): { x: number; z: number } {
    const { minX, maxX, minZ, maxZ } = this.terrain.playableBounds;
    const west = minX + MAP_EDGE_PADDING;
    const east = maxX - MAP_EDGE_PADDING;
    const south = minZ + MAP_EDGE_PADDING;
    const north = maxZ - MAP_EDGE_PADDING;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance =
        NEARBY_SPAWN_MIN_DISTANCE +
        Math.random() * (NEARBY_SPAWN_MAX_DISTANCE - NEARBY_SPAWN_MIN_DISTANCE);
      const x = playerPosition.x + Math.cos(angle) * distance;
      const z = playerPosition.z + Math.sin(angle) * distance;

      if (x >= west && x <= east && z >= south && z <= north) {
        return { x, z };
      }
    }

    return {
      x: clamp(playerPosition.x, west, east),
      z: clamp(playerPosition.z, south, north),
    };
  }

  private updateVisualState(meteor: Meteor, distanceSquared: number): void {
    if (!meteor.visual && distanceSquared <= FULL_VISUAL_ACTIVATION_DISTANCE_SQUARED) {
      this.activateFullVisual(meteor);
    } else if (meteor.visual && distanceSquared > FULL_VISUAL_DEACTIVATION_DISTANCE_SQUARED) {
      this.deactivateFullVisual(meteor);
    }

    if (meteor.visual) {
      this.syncMeteorVisual(meteor);
    }
  }

  private activateFullVisual(meteor: Meteor) {
    const rock = this.rocks.create(CORE_RADIUS);
    this.shadows.addShadowCaster(rock.mesh);
    const marker = this.createMarker(meteor.landing);
    meteor.visual = { ...rock, marker };
  }

  private deactivateFullVisual(meteor: Meteor) {
    const v = meteor.visual;
    if (!v) return;
    this.shadows.removeShadowCaster(v.mesh);
    v.mesh.dispose();
    v.trail.dispose();
    if (meteor.landed) {
      v.marker.metadata.phase = 0;
      this.ripples.push(v.marker);
    } else v.marker.dispose();
    meteor.visual = undefined;
  }

  private syncMeteorVisual(meteor: Meteor) {
    const v = meteor.visual!;
    v.mesh.position.copyFrom(meteor.position);
    v.mesh.position.y += CORE_RADIUS * 0.86;
    v.mesh.rotation.copyFrom(meteor.rotation);
    orientTrail(v, meteor.direction, 1.6 - 0.73 * meteor.remaining);
    v.marker.metadata.phase = (-meteor.remaining * FALL_HEIGHT) / meteor.fallSpeed;
  }

  private createMarker(at: Vector3) {
    // Follow the same two triangles per tile as the playable ground. Mask
    // the circle in the shader so the warning and impact wave share a mesh.
    const marker = new Mesh("meteor-warning", this.scene);
    const step = TERRAIN_GRID_STEP;
    const span = LANDING_MARKER_RADIUS * 2.6;
    const roof = at.y > this.terrain.getHeightAt(at.x, at.z) + 1;
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = [];
    for (let x = Math.floor((at.x - span) / step) * step; x < at.x + span; x += step) {
      for (let z = Math.floor((at.z - span) / step) * step; z < at.z + span; z += step) {
        const i = positions.length / 3;
        for (const [px, pz] of [
          [x, z],
          [x + step, z],
          [x + step, z + step],
          [x, z + step],
        ]) {
          positions.push(px, roof ? at.y : this.terrain.getHeightAt(px, pz), pz);
          uvs.push((px - at.x) / LANDING_MARKER_RADIUS, (pz - at.z) / LANDING_MARKER_RADIUS);
        }
        indices.push(i, i + 1, i + 3, i + 3, i + 1, i + 2);
      }
    }
    const data = new VertexData();
    data.positions = positions;
    data.uvs = uvs;
    data.indices = indices;
    data.applyToMesh(marker);
    marker.material = this.warning;
    marker.isPickable = false;
    marker.metadata = { phase: -1 };
    marker.freezeWorldMatrix();
    return marker;
  }

  private updateCollisionState(meteor: Meteor, distanceSquared: number): void {
    if (
      meteor.surfaceCollisionId === undefined &&
      distanceSquared <= COLLISION_ACTIVATION_DISTANCE_SQUARED
    ) {
      const collisionSurface = this.syncMeteorCollisionSurface(meteor);
      if (collisionSurface.length === 0) {
        return;
      }
      meteor.surfaceCollisionId = this.terrain.addCollisionTriangleSurface(collisionSurface);
      return;
    }

    if (
      meteor.surfaceCollisionId !== undefined &&
      distanceSquared > COLLISION_DEACTIVATION_DISTANCE_SQUARED
    ) {
      this.terrain.removeCollisionTriangleSurface(meteor.surfaceCollisionId);
      meteor.surfaceCollisionId = undefined;
      return;
    }

    if (meteor.surfaceCollisionId !== undefined) {
      this.terrain.updateCollisionTriangleSurface(
        meteor.surfaceCollisionId,
        this.syncMeteorCollisionSurface(meteor),
      );
    }
  }

  private syncMeteorCollisionSurface(meteor: Meteor): Float32Array {
    if (!meteor.visual) {
      return meteor.collisionSurface ?? new Float32Array();
    }

    meteor.collisionSurface = extractWorldCollisionSurface(
      [meteor.visual.mesh],
      undefined,
      meteor.collisionSurface,
    );
    return meteor.collisionSurface;
  }

  private landMeteor(meteor: Meteor) {
    meteor.landed = true;
    gameAudio.play("meteorImpact", meteor.landing);
    if (meteor.visual) this.bursts.spawn(meteor.landing, CORE_RADIUS);
    this.deactivateFullVisual(meteor);
  }

  private disposeMeteor(meteor: Meteor): void {
    if (meteor.surfaceCollisionId !== undefined) {
      this.terrain.removeCollisionTriangleSurface(meteor.surfaceCollisionId);
      meteor.surfaceCollisionId = undefined;
    }
    this.deactivateFullVisual(meteor);
  }
}

function createMarkerMaterial(scene: Scene) {
  const material = new ShaderMaterial(
    "impact-ring",
    scene,
    {
      vertexSource: `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 worldViewProjection;
      varying vec2 offset;
      void main(){
        offset=uv;
        gl_Position=worldViewProjection*vec4(position,1.);
      }`,
      fragmentSource: `
      precision highp float;
      varying vec2 offset;
      uniform float phase;
      void main(){
        float r=length(offset);
        if(phase<0.){
          float urgency=smoothstep(-2.,0.,phase);
          float pulse=.5+.5*cos(phase*10.);
          float rim=1.-smoothstep(.025,.086,abs(r-1.));
          float inward=1.-smoothstep(.02,.074,abs(r-.96*min(1.,-phase)));
          float shadow=1.-smoothstep(.78,1.,r);
          vec3 ember=mix(vec3(1.,.32,.05),vec3(1.,.8,.23),pulse*urgency);
          vec3 color=mix(vec3(.27+.42*urgency,.065,.025),ember,max(rim,inward));
          float alpha=max(shadow*(.23+.27*urgency),max(rim*(.48+.4*urgency),inward*.76));
          gl_FragColor=vec4(color,alpha);
        }else{
          float radius=.36+2.02*(1.-(1.-phase)*(1.-phase));
          float wave=1.-smoothstep(.02,.21,abs(r-radius));
          float burn=1.-smoothstep(.3,radius+.4,r);
          gl_FragColor=vec4(1.,.46+wave*.36,.1+.19*wave,(wave*.89+burn*.58)*(1.-phase));
        }
      }`,
    },
    {
      attributes: ["position", "uv"],
      uniforms: ["worldViewProjection", "phase"],
      needAlphaBlending: true,
    },
  );
  material.onBindObservable.add((mesh) =>
    material.getEffect().setFloat("phase", mesh?.metadata.phase ?? -1),
  );
  material.backFaceCulling = false;
  material.zOffset = -1;
  material.zOffsetUnits = -2;
  return material;
}

function horizontalDistanceSquared(first: Readonly<Vector3>, second: Readonly<Vector3>): number {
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
