import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/loaders/glTF";
import { HitFlash } from "./Combat";
import type { MeleeAttack } from "./Combat";
import { CollisionRig } from "./CollisionRig";
import { PlayerHat } from "./PlayerHat";
import { gameAudio } from "./GameAudio";
import type { SpatialSoundLoop } from "./GameAudio";
import type {
  CollisionRigSegment,
  CollisionRigSphere,
} from "./CollisionRig";
import type { HazardContact, HazardKind } from "./HazardWorld";
import type { TerrainSurface } from "./Terrain";

const PLAYER_SCALE = 1.2;
export interface PlayerTraversal {
  readonly start: { x: number; z: number; yaw: number };
  move(position: Vector3, direction: Vector3, distance: number, dt: number): void;
  reset(): void;
}

const PLAYER_COLLISION_SEGMENTS: CollisionRigSegment[] = [
  { start: "Hips", end: "Torso", radius: 4.15, samples: 2 },
  { start: "Torso", end: "Shoulders", radius: 3.8, samples: 2 },
  { start: "Shoulders", end: "Head", radius: 3.3, samples: 3 },
  { start: "Back", end: "Tail1", radius: 3.25, samples: 2 },
  { start: "Tail1", end: "Tail2", radius: 2.75, samples: 2 },
  { start: "Tail2", end: "Tail3", radius: 2.25, samples: 2 },
  { start: "Tail3", end: "Tail4", radius: 1.7, samples: 2 },
  { start: "Tail4", end: "Tail5", radius: 1.2, samples: 2 },
  { start: "BackUpLeg.L", end: "BackLowLeg.L", radius: 1.8, samples: 2 },
  { start: "BackUpLeg.R", end: "BackLowLeg.R", radius: 1.8, samples: 2 },
  { start: "FrontUpLeg.L", end: "FrontLowLeg.L", radius: 1.2, samples: 2 },
  { start: "FrontUpLeg.R", end: "FrontLowLeg.R", radius: 1.2, samples: 2 },
].map((segment) => ({
  ...segment,
  radius: segment.radius * PLAYER_SCALE,
}));

export class Player {
  private static readonly moveSpeed = 100;
  private static readonly sprintSpeedMultiplier = 1.5;
  private static readonly rotationSpeed = 5;
  private static readonly walkAnimationSpeed = 3;
  private static readonly collisionRadius = 8.5 * PLAYER_SCALE;
  private static readonly collisionHeight = 30 * PLAYER_SCALE;
  private static readonly movementStep = 3;
  private static readonly maximumHealth = 10;
  private static readonly maximumStamina = 100;
  private static readonly staminaDrainPerSecond =
    Player.maximumStamina / 5;
  private static readonly staminaRecoveryPerSecond =
    Player.maximumStamina / 5;
  private static readonly attackDamage = 1;
  private static readonly attackDurationSeconds = 1.17;
  private static readonly attackHitTimeSeconds = 0.55;
  private static readonly attackRange = 25;
  private static readonly attackHalfAngleCosine = Math.cos(Math.PI / 3);

  readonly mesh: TransformNode;
  readonly cameraTarget: TransformNode;
  readonly hat: PlayerHat;
  private readonly attackOrigin: TransformNode;
  private readonly animations: readonly AnimationGroup[];
  private readonly terrain: TerrainSurface;
  private readonly traversal?: PlayerTraversal;
  private readonly collisionRig: CollisionRig;
  private readonly hitFlash: HitFlash;
  private readonly walkSound: SpatialSoundLoop;
  private currentAnimation?: AnimationGroup;
  private currentHazardContacts: readonly HazardContact[] = [];
  private currentHealth = Player.maximumHealth;
  private currentStamina = Player.maximumStamina;
  private sprintLockedUntilRelease = false;
  private attacking = false;
  private attackElapsedSeconds = 0;
  private attackHitDelivered = false;

  private constructor(
    mesh: TransformNode,
    cameraTarget: TransformNode,
    attackOrigin: TransformNode,
    animations: readonly AnimationGroup[],
    terrain: TerrainSurface,
    collisionRig: CollisionRig,
    hitFlash: HitFlash,
    hat: PlayerHat,
    traversal?: PlayerTraversal,
  ) {
    this.mesh = mesh;
    this.cameraTarget = cameraTarget;
    this.attackOrigin = attackOrigin;
    this.animations = animations;
    this.terrain = terrain;
    this.traversal = traversal;
    this.collisionRig = collisionRig;
    this.hitFlash = hitFlash;
    this.hat = hat;
    this.walkSound = gameAudio.createSpatialLoop("dinoWalk");
    this.walkSound.setPosition(mesh.position);
    mesh.onDisposeObservable.addOnce(() => this.walkSound.dispose());
  }

  static async create(
    scene: Scene,
    terrain: TerrainSurface,
    shadows: ShadowGenerator,
    traversal?: PlayerTraversal,
    spawn?: PlayerTraversal["start"],
  ): Promise<Player> {
    const result = await ImportMeshAsync(
      `${import.meta.env.BASE_URL}models/Trex_bighead.glb`,
      scene,
    );
    const model = result.meshes[0];
    const playerRoot = new TransformNode("player", scene);
    playerRoot.scaling.setAll(PLAYER_SCALE);
    model.parent = playerRoot;
    const cameraTarget = new TransformNode("player-camera-target", scene);
    cameraTarget.parent = playerRoot;
    cameraTarget.position.y = 8;
    const attackOrigin = result.transformNodes.find(
      (node) => node.name === "Head",
    );
    if (!attackOrigin) {
      throw new Error("플레이어 공격 기준점을 찾을 수 없습니다: Head");
    }
    const player = new Player(
      playerRoot,
      cameraTarget,
      attackOrigin,
      result.animationGroups,
      terrain,
      new CollisionRig(result.transformNodes, PLAYER_COLLISION_SEGMENTS),
      new HitFlash(result.meshes),
      new PlayerHat(result.skeletons[0], playerRoot, shadows),
      traversal,
    );

    const bounds = terrain.playableBounds;
    const { x, z, yaw } = traversal?.start ?? spawn ?? {
      x: (bounds.minX + bounds.maxX) / 2,
      z: (bounds.minZ + bounds.maxZ) / 2,
      yaw: 0,
    };
    player.mesh.position.set(x, terrain.getHeightAt(x, z), z);
    player.mesh.rotation.y = yaw;
    player.play("TRex_Idle");

    return player;
  }

  play(name: string, loop = true, speedMultiplier = 1): void {
    const isWalking = name === "TRex_Walk";
    this.walkSound.setPlaybackRate(
      isWalking ? Math.min(1.45, speedMultiplier) : 1,
    );
    this.walkSound.setActive(isWalking);
    const animation = this.animations.find((group) => group.name === name);

    if (!animation) {
      throw new Error(`플레이어 애니메이션을 찾을 수 없습니다: ${name}`);
    }

    const speedRatio =
      name === "TRex_Walk"
        ? Player.walkAnimationSpeed * speedMultiplier
        : 1;

    if (this.currentAnimation === animation && animation.isPlaying) {
      animation.speedRatio = speedRatio;
      return;
    }

    this.animations.forEach((group) => group.stop(true));
    animation.reset();
    animation.start(loop, speedRatio);
    this.currentAnimation = animation;
  }

  get hazardContacts(): readonly HazardContact[] {
    return this.currentHazardContacts;
  }

  get health(): number {
    return this.currentHealth;
  }

  get maxHealth(): number {
    return Player.maximumHealth;
  }

  get stamina(): number {
    return this.currentStamina;
  }

  get maxStamina(): number {
    return Player.maximumStamina;
  }

  get bodyCollisionRadius(): number {
    return Player.collisionRadius;
  }

  get bodyCollisionHeight(): number {
    return Player.collisionHeight;
  }

  get hazardCollisionSpheres(): readonly CollisionRigSphere[] {
    return this.collisionRig.getWorldSpheres();
  }

  setHazardContacts(contacts: readonly HazardContact[]): void {
    this.currentHazardContacts = contacts;
  }

  isTouchingHazard(kind: HazardKind): boolean {
    return this.currentHazardContacts.some((contact) => contact.kind === kind);
  }

  takeDamage(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }

    const wasAlive = this.currentHealth > 0;
    this.currentHealth = Math.max(0, this.currentHealth - amount);
    this.hitFlash.trigger();
    if (wasAlive && this.currentHealth === 0) {
      this.walkSound.setActive(false);
      gameAudio.play("dinoDie", this.mesh.position);
    }
  }

  heal(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) {
      return;
    }

    this.currentHealth = Math.min(
      Player.maximumHealth,
      this.currentHealth + amount,
    );
  }

  teleportTo(x: number, z: number): void {
    this.traversal?.reset();
    this.mesh.position.x = x;
    this.mesh.position.z = z;
    this.terrain.constrainPosition(this.mesh.position);
    this.mesh.position.y = this.terrain.getHeightAt(
      this.mesh.position.x,
      this.mesh.position.z,
    );
    this.collisionRig.resolveRoot(this.mesh, this.terrain);
    this.terrain.constrainPosition(this.mesh.position);
    this.mesh.position.y = this.terrain.getHeightAt(
      this.mesh.position.x,
      this.mesh.position.z,
    );
  }

  update(
    movementDirection: Vector3,
    sprintRequested: boolean,
    attackRequested: boolean,
    deltaSeconds: number,
  ): MeleeAttack | undefined {
    this.walkSound.setPosition(this.mesh.position);
    this.hitFlash.update(deltaSeconds);
    if (attackRequested && !this.attacking) {
      this.startAttack();
    }

    const hasMovementInput = movementDirection.lengthSquared() > 0;
    const isMoving = hasMovementInput && !this.attacking;
    if (!sprintRequested) {
      this.sprintLockedUntilRelease = false;
    }

    const isSprinting =
      isMoving &&
      sprintRequested &&
      !this.sprintLockedUntilRelease &&
      this.currentStamina > 0;

    if (isSprinting) {
      this.currentStamina = Math.max(
        0,
        this.currentStamina - Player.staminaDrainPerSecond * deltaSeconds,
      );
      if (this.currentStamina === 0) {
        this.sprintLockedUntilRelease = true;
      }
    } else {
      this.currentStamina = Math.min(
        Player.maximumStamina,
        this.currentStamina + Player.staminaRecoveryPerSecond * deltaSeconds,
      );
    }

    if (hasMovementInput) {
      const targetHeading = Math.atan2(
        movementDirection.x,
        movementDirection.z,
      );
      const difference = targetHeading - this.mesh.rotation.y;
      const shortestTurn = Math.atan2(
        Math.sin(difference),
        Math.cos(difference),
      );
      const maximumTurn = Player.rotationSpeed * deltaSeconds;
      this.mesh.rotation.y += Math.max(
        -maximumTurn,
        Math.min(maximumTurn, shortestTurn),
      );
    }

    const speed = Player.moveSpeed * (isSprinting ? Player.sprintSpeedMultiplier : 1);
    const distance = isMoving ? speed * deltaSeconds : 0;
    const steps = Math.max(1, Math.ceil(distance / Player.movementStep));
    const position = this.mesh.position;
    if (isMoving || this.traversal) {
      for (let step = 0; step < steps; step++) {
        if (this.traversal) {
          this.traversal.move(position, movementDirection, distance / steps, deltaSeconds / steps);
        } else {
          movementDirection.scaleAndAddToRef(distance / steps, position);
          this.terrain.constrainPosition(position);
          position.y = this.terrain.getHeightAt(position.x, position.z);
        }
        this.collisionRig.resolveRoot(this.mesh, this.terrain);
      }
    }

    this.terrain.constrainPosition(position);
    if (!this.traversal) position.y = this.terrain.getHeightAt(position.x, position.z);
    this.collisionRig.resolveRoot(this.mesh, this.terrain);
    this.terrain.constrainPosition(position);
    const ground = this.terrain.getHeightAt(position.x, position.z);
    position.y = this.traversal ? Math.max(ground, position.y) : ground;

    const attack = this.updateAttack(deltaSeconds);
    if (!this.attacking) {
      this.play(
        isMoving ? "TRex_Walk" : "TRex_Idle",
        true,
        isSprinting ? Player.sprintSpeedMultiplier : 1,
      );
    }
    return attack;
  }

  private startAttack(): void {
    this.attacking = true;
    this.attackElapsedSeconds = 0;
    this.attackHitDelivered = false;
    gameAudio.play("dinoAttack", this.mesh.position);
    this.play("TRex_Attack", false);
  }

  private updateAttack(deltaSeconds: number): MeleeAttack | undefined {
    if (!this.attacking) {
      return undefined;
    }

    this.attackElapsedSeconds += deltaSeconds;
    let attack: MeleeAttack | undefined;
    if (
      !this.attackHitDelivered &&
      this.attackElapsedSeconds >= Player.attackHitTimeSeconds
    ) {
      this.attackHitDelivered = true;
      const rotation = this.mesh.rotation.y;
      attack = {
        origin: this.attackOrigin.getAbsolutePosition().clone(),
        direction: new Vector3(Math.sin(rotation), 0, Math.cos(rotation)),
        range: Player.attackRange,
        halfAngleCosine: Player.attackHalfAngleCosine,
        damage: Player.attackDamage,
      };
    }

    if (this.attackElapsedSeconds >= Player.attackDurationSeconds) {
      this.attacking = false;
    }
    return attack;
  }
}
