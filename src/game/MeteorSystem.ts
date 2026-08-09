import { AssetContainer } from "@babylonjs/core/assetContainer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import type { TerrainSurface } from "./Terrain";

interface Meteor {
  root: TransformNode;
  shadowMarker: Mesh;
  shadowCasters: readonly AbstractMesh[];
  collisionId: number;
  fallSpeed: number;
  spinSpeed: Vector3;
  impactHeight: number;
}

interface Debris {
  mesh: Mesh;
  velocity: Vector3;
  spinSpeed: Vector3;
  remainingSeconds: number;
}

/** Spawns comet.glb and keeps a clear landing shadow below each comet. */
export class MeteorSystem {
  private readonly meteors: Meteor[] = [];
  private readonly debris: Debris[] = [];
  private readonly scene: Scene;
  private readonly shadows: ShadowGenerator;
  private readonly meteorAsset: AssetContainer;
  private readonly terrain: TerrainSurface;
  private readonly debrisMaterial: StandardMaterial;
  private readonly shadowMaterial: StandardMaterial;
  private spawnCooldown = 0.8;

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

    for (const material of meteorAsset.materials) {
      if (material instanceof PBRMaterial) {
        material.emissiveColor = new Color3(1, 0.12, 0.015);
        material.emissiveIntensity = 0.9;
      }
    }

    this.debrisMaterial = new StandardMaterial("meteor-debris", scene);
    this.debrisMaterial.diffuseColor = new Color3(0.24, 0.07, 0.025);
    this.debrisMaterial.emissiveColor = new Color3(0.55, 0.055, 0.008);
    this.debrisMaterial.specularColor = Color3.Black();

    this.shadowMaterial = new StandardMaterial("meteor-shadow-marker", scene);
    this.shadowMaterial.diffuseColor = Color3.Black();
    this.shadowMaterial.specularColor = Color3.Black();
    this.shadowMaterial.alpha = 0.48;
    this.shadowMaterial.disableLighting = true;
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
    return new MeteorSystem(scene, shadows, meteorAsset, terrain);
  }

  update(deltaSeconds: number, playerPosition: Vector3): void {
    this.updateDebris(deltaSeconds);
    this.spawnCooldown -= deltaSeconds;
    if (this.spawnCooldown <= 0) {
      this.spawn(playerPosition);
      this.spawnCooldown = 1.8 + Math.random() * 0.8;
    }

    for (let index = this.meteors.length - 1; index >= 0; index -= 1) {
      const meteor = this.meteors[index];
      meteor.root.position.y -= meteor.fallSpeed * deltaSeconds;
      meteor.root.rotation.addInPlace(meteor.spinSpeed.scale(deltaSeconds));
      this.terrain.updateCollisionObstacle(meteor.collisionId, {
        x: meteor.root.position.x,
        z: meteor.root.position.z,
        radius: 10,
        minY: meteor.root.position.y - 9,
        maxY: meteor.root.position.y + 32,
      });

      if (meteor.root.position.y <= meteor.impactHeight) {
        meteor.root.position.y = meteor.impactHeight;
        this.terrain.removeCollisionObstacle(meteor.collisionId);
        this.createDebrisBurst(meteor.root.position);
        meteor.shadowCasters.forEach((mesh) =>
          this.shadows.removeShadowCaster(mesh),
        );
        meteor.root.dispose();
        meteor.shadowMarker.dispose();
        this.meteors.splice(index, 1);
      }
    }
  }

  private spawn(playerPosition: Vector3): void {
    const angle = Math.random() * Math.PI * 2;
    const distance = 18 + Math.random() * 45;
    const entries = this.meteorAsset.instantiateModelsToScene();
    const root = entries.rootNodes[0] as TransformNode;
    const impactX = playerPosition.x + Math.cos(angle) * distance;
    const impactZ = playerPosition.z + Math.sin(angle) * distance;
    const impactHeight = this.terrain.getMeteorImpactHeightAt(impactX, impactZ);
    root.name = "meteor";
    root.position.set(
      impactX,
      impactHeight + 105,
      impactZ,
    );
    root.scaling.setAll(0.7);

    const shadowMarker = MeshBuilder.CreateDisc(
      "meteor-landing-shadow",
      { radius: 8, tessellation: 48 },
      this.scene,
    );
    shadowMarker.rotation.x = Math.PI / 2;
    shadowMarker.position.set(root.position.x, impactHeight + 0.04, root.position.z);
    shadowMarker.material = this.shadowMaterial;

    const shadowCasters = root.getChildMeshes();
    shadowCasters.forEach((mesh) => this.shadows.addShadowCaster(mesh));
    const collisionId = this.terrain.addCollisionObstacle({
      x: root.position.x,
      z: root.position.z,
      radius: 10,
      minY: root.position.y - 9,
      maxY: root.position.y + 32,
    });
    this.meteors.push({
      root,
      shadowMarker,
      shadowCasters,
      collisionId,
      fallSpeed: 48 + Math.random() * 12,
      spinSpeed: new Vector3(
        1 + Math.random() * 2,
        1 + Math.random() * 2,
        1 + Math.random() * 2,
      ),
      impactHeight,
    });
  }

  private createDebrisBurst(impactPosition: Vector3): void {
    const fragmentCount = 14;

    for (let index = 0; index < fragmentCount; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const horizontalSpeed = 11 + Math.random() * 18;
      const lifetime = 0.9 + Math.random() * 0.65;
      const fragment = MeshBuilder.CreatePolyhedron(
        "meteor-debris",
        { type: 1, size: 1 },
        this.scene,
      );
      fragment.position.set(
        impactPosition.x + Math.cos(angle) * 2,
        impactPosition.y + 1 + Math.random() * 2.5,
        impactPosition.z + Math.sin(angle) * 2,
      );
      fragment.scaling.set(
        0.45 + Math.random() * 0.9,
        0.35 + Math.random() * 0.7,
        0.45 + Math.random() * 0.9,
      );
      fragment.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI,
      );
      fragment.material = this.debrisMaterial;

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
