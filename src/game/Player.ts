import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/loaders/glTF";
import type { HazardContact, HazardKind } from "./HazardWorld";
import { PLAYER_START_POSITION } from "./Terrain";
import type { TerrainSurface } from "./Terrain";

export class Player {
  private static readonly moveSpeed = 1000;
  private static readonly rotationSpeed = 2.5;
  private static readonly walkAnimationSpeed = 3;
  private static readonly collisionRadius = 8.5;
  private static readonly collisionHeight = 30;
  private static readonly movementStep = 3;

  readonly mesh: TransformNode;
  readonly cameraTarget: TransformNode;
  private readonly animations: readonly AnimationGroup[];
  private readonly terrain: TerrainSurface;
  private currentAnimation?: AnimationGroup;
  private currentHazardContacts: readonly HazardContact[] = [];

  private constructor(
    mesh: TransformNode,
    cameraTarget: TransformNode,
    animations: readonly AnimationGroup[],
    terrain: TerrainSurface,
  ) {
    this.mesh = mesh;
    this.cameraTarget = cameraTarget;
    this.animations = animations;
    this.terrain = terrain;
  }

  static async create(scene: Scene, terrain: TerrainSurface): Promise<Player> {
    const result = await ImportMeshAsync("/models/trex_bighead.glb", scene);
    const model = result.meshes[0];
    const playerRoot = new TransformNode("player", scene);
    model.parent = playerRoot;
    const cameraTarget = new TransformNode("player-camera-target", scene);
    cameraTarget.parent = playerRoot;
    cameraTarget.position.y = 8;
    const player = new Player(
      playerRoot,
      cameraTarget,
      result.animationGroups,
      terrain,
    );

    player.mesh.position = new Vector3(
      PLAYER_START_POSITION.x,
      terrain.getHeightAt(
        PLAYER_START_POSITION.x,
        PLAYER_START_POSITION.z,
      ),
      PLAYER_START_POSITION.z,
    );
    player.mesh.rotation.y = 0;
    player.play("TRex_Idle");

    return player;
  }

  play(name: string, loop = true): void {
    const animation = this.animations.find((group) => group.name === name);

    if (!animation) {
      throw new Error(`플레이어 애니메이션을 찾을 수 없습니다: ${name}`);
    }

    if (this.currentAnimation === animation) {
      return;
    }

    this.animations.forEach((group) => group.stop());
    const speedRatio =
      name === "TRex_Walk" ? Player.walkAnimationSpeed : 1;
    animation.start(loop, speedRatio);
    this.currentAnimation = animation;
  }

  get hazardContacts(): readonly HazardContact[] {
    return this.currentHazardContacts;
  }

  get bodyCollisionRadius(): number {
    return Player.collisionRadius;
  }

  get bodyCollisionHeight(): number {
    return Player.collisionHeight;
  }

  setHazardContacts(contacts: readonly HazardContact[]): void {
    this.currentHazardContacts = contacts;
  }

  isTouchingHazard(kind: HazardKind): boolean {
    return this.currentHazardContacts.some((contact) => contact.kind === kind);
  }

  teleportTo(x: number, z: number): void {
    this.mesh.position.x = x;
    this.mesh.position.z = z;
    this.terrain.constrainPosition(this.mesh.position);
    this.mesh.position.y = this.terrain.getHeightAt(
      this.mesh.position.x,
      this.mesh.position.z,
    );
    this.terrain.resolveCollisions(
      this.mesh.position,
      Player.collisionRadius,
      Player.collisionHeight,
    );
    this.mesh.position.y = this.terrain.getHeightAt(
      this.mesh.position.x,
      this.mesh.position.z,
    );
  }

  update(
    forwardAxis: number,
    turnAxis: number,
    deltaSeconds: number,
  ): void {
    this.mesh.rotation.y +=
      turnAxis * Player.rotationSpeed * deltaSeconds;

    if (forwardAxis !== 0) {
      const rotation = this.mesh.rotation.y;
      const forwardDirection = new Vector3(
        Math.sin(rotation),
        0,
        Math.cos(rotation),
      );
      const movementDistance =
        forwardAxis * Player.moveSpeed * deltaSeconds;
      const steps = Math.max(
        1,
        Math.ceil(Math.abs(movementDistance) / Player.movementStep),
      );
      const stepDistance = movementDistance / steps;

      for (let step = 0; step < steps; step += 1) {
        this.mesh.position.addInPlace(
          forwardDirection.scale(stepDistance),
        );
        this.terrain.constrainPosition(this.mesh.position);
        this.mesh.position.y = this.terrain.getHeightAt(
          this.mesh.position.x,
          this.mesh.position.z,
        );
        this.terrain.resolveCollisions(
          this.mesh.position,
          Player.collisionRadius,
          Player.collisionHeight,
        );
      }
    }

    this.terrain.constrainPosition(this.mesh.position);
    this.mesh.position.y = this.terrain.getHeightAt(
      this.mesh.position.x,
      this.mesh.position.z,
    );
    this.terrain.resolveCollisions(
      this.mesh.position,
      Player.collisionRadius,
      Player.collisionHeight,
    );
    this.terrain.constrainPosition(this.mesh.position);
    this.mesh.position.y = this.terrain.getHeightAt(
      this.mesh.position.x,
      this.mesh.position.z,
    );
    this.play(forwardAxis === 0 ? "TRex_Idle" : "TRex_Walk");
  }
}
