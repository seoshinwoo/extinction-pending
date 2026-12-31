import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { HitFlash, isMeleeAttackHit } from "../../Combat";
import type { MeleeAttack } from "../../Combat";
import { CollisionRig } from "../../CollisionRig";
import type { CollisionRigSegment } from "../../CollisionRig";
import { gameAudio } from "../../GameAudio";
import type { SpatialSoundLoop } from "../../GameAudio";
import type { Player } from "../../Player";
import type { TerrainSurface } from "../../Terrain";

const MAMMOTH_COLLISION_SEGMENTS = [
  { start: "Tail", end: "Body", radius: 17, samples: 3 },
  { start: "Body", end: "Head", radius: 19, samples: 3 },
  { start: "Head", radius: 14 },
  { start: "Head", end: "Trunk_1", radius: 9, samples: 2 },
  { start: "Trunk_1", end: "Trunk_2", radius: 7.5, samples: 2 },
  { start: "Trunk_2", end: "Trunk_3", radius: 6.25, samples: 2 },
  { start: "Trunk_3", end: "Trunk_4", radius: 4.75, samples: 2 },
  { start: "Back_L_Upper", end: "Back_L_Lower", radius: 7, samples: 2 },
  { start: "Back_R_Upper", end: "Back_R_Lower", radius: 7, samples: 2 },
  { start: "Front_L_Upper", end: "Front_L_Lower", radius: 7, samples: 2 },
  { start: "Front_R_Upper", end: "Front_R_Lower", radius: 7, samples: 2 },
] as const satisfies readonly CollisionRigSegment[];

type MammothAnimationName = "Walk" | "Attack" | "Death";
type MammothBehaviorState =
  | "wander"
  | "approach"
  | "charge"
  | "attack"
  | "retreat"
  | "give-up"
  | "dead";

export type MammothAllowedPosition = (x: number, z: number) => boolean;

const MAXIMUM_HEALTH = 10;
const DETECTION_RANGE = 700;
const WANDER_RADIUS = 560;
const WANDER_ARRIVAL_DISTANCE = 42;
const WANDER_SPEED = 28;
const APPROACH_SPEED = 55;
const CHARGE_SPEED = 130;
const RETREAT_SPEED = 58;
const WANDER_TURN_SPEED = 0.8;
const APPROACH_TURN_SPEED = 1.8;
const CHARGE_TURN_SPEED = 0.9;
const RETREAT_TURN_SPEED = 1.35;
const MOVEMENT_STEP = 4;
const ATTACK_DURATION_SECONDS = 1.34;
const ATTACK_HIT_TIME_SECONDS = 0.67;
const ATTACK_DAMAGE = 1;
const ATTACK_TRIGGER_DISTANCE = 82;
const ATTACK_RANGE = 30;
const ATTACK_HALF_ANGLE_COSINE = Math.cos(Math.PI / 3);
const ATTACK_TRIGGER_HALF_ANGLE = Math.PI / 3;
const GIVE_UP_AFTER_MISSES_SECONDS = 20;
const GIVE_UP_DURATION_SECONDS = 5;

/**
 * One roaming mammoth. It alternates a measured approach with a full charge,
 * briefly repositions after each attack, and abandons an unreachable player.
 */
export class Mammoth {
  readonly mesh: TransformNode;
  private readonly animations: readonly AnimationGroup[];
  private readonly attackOrigin: TransformNode;
  private readonly collisionRig: CollisionRig;
  private readonly terrain: TerrainSurface;
  private readonly hitFlash: HitFlash;
  private readonly walkSound: SpatialSoundLoop;
  private readonly homePosition: Vector3;
  private readonly allowedPosition: MammothAllowedPosition;
  private readonly wanderTarget = new Vector3();
  private currentAnimation?: AnimationGroup;
  private currentHealth = MAXIMUM_HEALTH;
  private state: MammothBehaviorState = "wander";
  private stateElapsedSeconds = 0;
  private stateDurationSeconds = 0;
  private secondsWithoutSuccessfulHit = 0;
  private wanderPauseSeconds = 0;
  private stuckSeconds = 0;
  private retreatHeading = 0;
  private attackHitDelivered = false;
  private randomState: number;

  private constructor(
    mesh: TransformNode,
    animations: readonly AnimationGroup[],
    attackOrigin: TransformNode,
    collisionRig: CollisionRig,
    terrain: TerrainSurface,
    hitFlash: HitFlash,
    homePosition: Vector3,
    allowedPosition: MammothAllowedPosition,
    randomSeed: number,
  ) {
    this.mesh = mesh;
    this.animations = animations;
    this.attackOrigin = attackOrigin;
    this.collisionRig = collisionRig;
    this.terrain = terrain;
    this.hitFlash = hitFlash;
    this.homePosition = homePosition;
    this.allowedPosition = allowedPosition;
    this.randomState = randomSeed >>> 0;
    this.walkSound = gameAudio.createSpatialLoop("mammothWalk");
    this.walkSound.setPosition(mesh.position);
  }

  static create(
    asset: AssetContainer,
    scene: Scene,
    terrain: TerrainSurface,
    shadows: ShadowGenerator,
    position: Readonly<Vector3>,
    heading: number,
    index: number,
    allowedPosition: MammothAllowedPosition,
    randomSeed: number,
  ): Mammoth {
    const entries = asset.instantiateModelsToScene(
      (sourceName) => sourceName,
      false,
      { doNotInstantiate: true },
    );
    const mammothRoot = new TransformNode("mammoth-" + index, scene);
    for (const rootNode of entries.rootNodes) {
      rootNode.parent = mammothRoot;
    }

    mammothRoot.position.copyFrom(position);
    mammothRoot.position.y = terrain.getHeightAt(position.x, position.z);
    mammothRoot.rotation.y = heading;
    mammothRoot.computeWorldMatrix(true);

    const nodes = mammothRoot.getChildTransformNodes(false);
    const meshes = mammothRoot.getChildMeshes(false);
    const attackOrigin = nodes.find((node) => node.name === "Trunk_4");
    if (!attackOrigin) {
      entries.dispose();
      mammothRoot.dispose();
      throw new Error("매머드 공격 기준점을 찾을 수 없습니다: Trunk_4");
    }

    for (const mesh of meshes) {
      shadows.addShadowCaster(mesh);
    }

    const collisionRig = new CollisionRig(
      nodes,
      MAMMOTH_COLLISION_SEGMENTS,
    );
    const mammoth = new Mammoth(
      mammothRoot,
      entries.animationGroups,
      attackOrigin,
      collisionRig,
      terrain,
      new HitFlash(meshes),
      mammothRoot.position.clone(),
      allowedPosition,
      randomSeed,
    );

    mammoth.stopAnimations();
    collisionRig.resolveRoot(mammothRoot, terrain);
    mammothRoot.position.y = terrain.getHeightAt(
      mammothRoot.position.x,
      mammothRoot.position.z,
    );
    mammoth.homePosition.copyFrom(mammothRoot.position);
    mammoth.chooseWanderTarget();
    mammoth.showRestPose();
    collisionRig.syncObstacles(terrain);
    mammothRoot.onDisposeObservable.add(() => {
      mammoth.walkSound.dispose();
      collisionRig.disposeObstacles(terrain);
    });
    return mammoth;
  }

  update(deltaSeconds: number, player: Player): void {
    this.walkSound.setPosition(this.mesh.position);
    const simulationDelta = Math.min(
      0.1,
      Math.max(0, deltaSeconds),
    );
    this.hitFlash.update(simulationDelta);
    if (this.state === "dead") {
      return;
    }

    if (this.isEngaged()) {
      this.secondsWithoutSuccessfulHit += simulationDelta;
      if (
        this.secondsWithoutSuccessfulHit >=
        GIVE_UP_AFTER_MISSES_SECONDS
      ) {
        this.beginGiveUp();
      }
    }

    switch (this.state) {
      case "wander":
        this.updateWander(simulationDelta);
        if (this.canDetect(player)) {
          this.beginEngagement();
        }
        break;
      case "approach":
        this.updateApproach(simulationDelta, player);
        break;
      case "charge":
        this.updateCharge(simulationDelta, player);
        break;
      case "attack":
        this.updateAttack(simulationDelta, player);
        break;
      case "retreat":
        this.updateRetreat(simulationDelta, player);
        break;
      case "give-up":
        this.updateGiveUp(simulationDelta, player);
        break;
    }

    this.collisionRig.syncObstacles(this.terrain);
  }

  receiveAttack(attack: Readonly<MeleeAttack>): boolean {
    if (this.state === "dead") {
      return false;
    }

    const hit = this.collisionRig.getWorldSpheres().some((sphere) =>
      isMeleeAttackHit(attack, sphere.center, sphere.radius),
    );
    if (!hit) {
      return false;
    }

    this.takeDamage(attack.damage);
    return true;
  }

  takeDamage(amount: number): void {
    if (
      this.state === "dead" ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      return;
    }

    this.currentHealth = Math.max(0, this.currentHealth - amount);
    this.hitFlash.trigger();
    if (this.currentHealth === 0) {
      this.die();
    }
  }

  private updateWander(deltaSeconds: number): void {
    if (this.wanderPauseSeconds > 0) {
      this.wanderPauseSeconds = Math.max(
        0,
        this.wanderPauseSeconds - deltaSeconds,
      );
      this.showRestPose();
      if (this.wanderPauseSeconds === 0) {
        this.chooseWanderTarget();
      }
      return;
    }

    const distanceToTarget = horizontalDistance(
      this.mesh.position,
      this.wanderTarget,
    );
    if (distanceToTarget <= WANDER_ARRIVAL_DISTANCE) {
      this.wanderPauseSeconds = this.randomBetween(0.45, 1.35);
      this.showRestPose();
      return;
    }

    this.turnTowardPosition(
      this.wanderTarget,
      WANDER_TURN_SPEED,
      deltaSeconds,
    );
    const blocked = this.moveForward(WANDER_SPEED, deltaSeconds);
    this.playWalk(0.75);
    if (blocked && this.stuckSeconds >= 0.35) {
      this.stuckSeconds = 0;
      this.chooseWanderTarget();
    }
  }

  private updateApproach(
    deltaSeconds: number,
    player: Player,
  ): void {
    this.stateElapsedSeconds += deltaSeconds;
    if (this.tryStartAttack(player)) {
      return;
    }

    this.turnTowardPosition(
      player.mesh.position,
      APPROACH_TURN_SPEED,
      deltaSeconds,
    );
    const blocked = this.moveForward(APPROACH_SPEED, deltaSeconds);
    this.playWalk(1.05);
    if (this.tryStartAttack(player)) {
      return;
    }
    if (blocked && this.stuckSeconds >= 0.45) {
      this.beginRetreat(player);
      return;
    }
    if (this.stateElapsedSeconds >= this.stateDurationSeconds) {
      this.beginCharge();
    }
  }

  private updateCharge(deltaSeconds: number, player: Player): void {
    this.stateElapsedSeconds += deltaSeconds;
    if (this.tryStartAttack(player)) {
      return;
    }

    this.turnTowardPosition(
      player.mesh.position,
      CHARGE_TURN_SPEED,
      deltaSeconds,
    );
    const accelerationRatio = Math.min(
      1,
      this.stateElapsedSeconds / 0.8,
    );
    const speed =
      APPROACH_SPEED +
      (CHARGE_SPEED - APPROACH_SPEED) * accelerationRatio;
    const blocked = this.moveForward(speed, deltaSeconds);
    this.playWalk(2.1);
    if (this.tryStartAttack(player)) {
      return;
    }
    if (blocked && this.stuckSeconds >= 0.35) {
      this.beginRetreat(player);
      return;
    }
    if (this.stateElapsedSeconds >= this.stateDurationSeconds) {
      this.beginApproach();
    }
  }

  private updateAttack(deltaSeconds: number, player: Player): void {
    this.stateElapsedSeconds += deltaSeconds;
    if (
      !this.attackHitDelivered &&
      this.stateElapsedSeconds >= ATTACK_HIT_TIME_SECONDS
    ) {
      this.attackHitDelivered = true;
      const rotation = this.mesh.rotation.y;
      const attack: MeleeAttack = {
        origin: this.attackOrigin.getAbsolutePosition().clone(),
        direction: new Vector3(Math.sin(rotation), 0, Math.cos(rotation)),
        range: ATTACK_RANGE,
        halfAngleCosine: ATTACK_HALF_ANGLE_COSINE,
        damage: ATTACK_DAMAGE,
      };
      const hit = player.hazardCollisionSpheres.some((sphere) =>
        isMeleeAttackHit(attack, sphere.center, sphere.radius),
      );
      if (hit) {
        player.takeDamage(attack.damage);
        this.secondsWithoutSuccessfulHit = 0;
      }
    }

    if (this.stateElapsedSeconds >= ATTACK_DURATION_SECONDS) {
      this.beginRetreat(player);
    }
  }

  private updateRetreat(
    deltaSeconds: number,
    player: Player,
  ): void {
    this.stateElapsedSeconds += deltaSeconds;
    this.turnTowardAngle(
      this.retreatHeading,
      RETREAT_TURN_SPEED,
      deltaSeconds,
    );
    const blocked = this.moveForward(RETREAT_SPEED, deltaSeconds);
    this.playWalk(1.2);
    if (
      this.stateElapsedSeconds >= this.stateDurationSeconds ||
      (blocked && this.stuckSeconds >= 0.45)
    ) {
      this.beginApproach();
      this.turnTowardPosition(
        player.mesh.position,
        APPROACH_TURN_SPEED,
        deltaSeconds,
      );
    }
  }

  private updateGiveUp(
    deltaSeconds: number,
    player: Player,
  ): void {
    this.stateElapsedSeconds += deltaSeconds;
    this.updateWander(deltaSeconds);
    if (this.stateElapsedSeconds < GIVE_UP_DURATION_SECONDS) {
      return;
    }

    this.state = "wander";
    this.stateElapsedSeconds = 0;
    if (this.canDetect(player)) {
      this.beginEngagement();
    }
  }

  private beginEngagement(): void {
    this.secondsWithoutSuccessfulHit = 0;
    gameAudio.play("mammothRoar", this.mesh.position);
    this.beginApproach();
  }

  private beginApproach(): void {
    this.state = "approach";
    this.stateElapsedSeconds = 0;
    this.stateDurationSeconds = this.randomBetween(0.8, 1.4);
    this.stuckSeconds = 0;
    this.playWalk(1.05);
  }

  private beginCharge(): void {
    this.state = "charge";
    this.stateElapsedSeconds = 0;
    this.stateDurationSeconds = this.randomBetween(1.8, 2.6);
    this.stuckSeconds = 0;
    this.playWalk(2.1);
  }

  private beginAttack(): void {
    this.state = "attack";
    this.stateElapsedSeconds = 0;
    this.attackHitDelivered = false;
    this.stuckSeconds = 0;
    gameAudio.play("mammothAttack", this.mesh.position);
    this.playAnimation("Attack", false, 1);
  }

  private beginRetreat(player: Player): void {
    this.state = "retreat";
    this.stateElapsedSeconds = 0;
    this.stateDurationSeconds = this.randomBetween(0.8, 1.35);
    this.stuckSeconds = 0;
    const awayHeading = Math.atan2(
      this.mesh.position.x - player.mesh.position.x,
      this.mesh.position.z - player.mesh.position.z,
    );
    const side = this.nextRandom() < 0.5 ? -0.52 : 0.52;
    this.retreatHeading = normalizeAngle(awayHeading + side);
    this.playWalk(1.2);
  }

  private beginGiveUp(): void {
    this.state = "give-up";
    this.stateElapsedSeconds = 0;
    this.secondsWithoutSuccessfulHit = 0;
    this.stuckSeconds = 0;
    this.wanderPauseSeconds = 0;
    this.chooseWanderTarget();
    this.playWalk(0.75);
  }

  private tryStartAttack(player: Player): boolean {
    if (
      horizontalDistance(this.mesh.position, player.mesh.position) >
      ATTACK_TRIGGER_DISTANCE
    ) {
      return false;
    }

    const desiredHeading = Math.atan2(
      player.mesh.position.x - this.mesh.position.x,
      player.mesh.position.z - this.mesh.position.z,
    );
    if (
      Math.abs(
        normalizeAngle(desiredHeading - this.mesh.rotation.y),
      ) > ATTACK_TRIGGER_HALF_ANGLE
    ) {
      return false;
    }

    this.beginAttack();
    return true;
  }

  private canDetect(player: Player): boolean {
    return (
      this.allowedPosition(
        player.mesh.position.x,
        player.mesh.position.z,
      ) &&
      horizontalDistance(this.mesh.position, player.mesh.position) <=
        DETECTION_RANGE
    );
  }

  private isEngaged(): boolean {
    return (
      this.state === "approach" ||
      this.state === "charge" ||
      this.state === "attack" ||
      this.state === "retreat"
    );
  }

  private chooseWanderTarget(): void {
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const angle = this.nextRandom() * Math.PI * 2;
      const radius = this.randomBetween(120, WANDER_RADIUS);
      const x = this.homePosition.x + Math.sin(angle) * radius;
      const z = this.homePosition.z + Math.cos(angle) * radius;
      if (this.allowedPosition(x, z)) {
        this.wanderTarget.set(
          x,
          this.terrain.getHeightAt(x, z),
          z,
        );
        return;
      }
    }

    this.wanderTarget.copyFrom(this.homePosition);
  }

  private moveForward(speed: number, deltaSeconds: number): boolean {
    const distance = speed * deltaSeconds;
    const steps = Math.max(1, Math.ceil(distance / MOVEMENT_STEP));
    const stepDistance = distance / steps;
    const startX = this.mesh.position.x;
    const startZ = this.mesh.position.z;
    let regionBlocked = false;

    for (let step = 0; step < steps; step += 1) {
      const previousX = this.mesh.position.x;
      const previousZ = this.mesh.position.z;
      this.mesh.position.x +=
        Math.sin(this.mesh.rotation.y) * stepDistance;
      this.mesh.position.z +=
        Math.cos(this.mesh.rotation.y) * stepDistance;

      if (
        !this.allowedPosition(
          this.mesh.position.x,
          this.mesh.position.z,
        )
      ) {
        this.mesh.position.x = previousX;
        this.mesh.position.z = previousZ;
        regionBlocked = true;
        break;
      }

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
      if (
        !this.allowedPosition(
          this.mesh.position.x,
          this.mesh.position.z,
        )
      ) {
        this.mesh.position.x = previousX;
        this.mesh.position.z = previousZ;
        this.mesh.position.y = this.terrain.getHeightAt(
          previousX,
          previousZ,
        );
        regionBlocked = true;
        break;
      }
    }

    const actualDistance = Math.hypot(
      this.mesh.position.x - startX,
      this.mesh.position.z - startZ,
    );
    const blocked = regionBlocked || actualDistance < distance * 0.2;
    this.stuckSeconds = blocked
      ? this.stuckSeconds + deltaSeconds
      : 0;
    return blocked;
  }

  private turnTowardPosition(
    position: Readonly<Vector3>,
    turnSpeed: number,
    deltaSeconds: number,
  ): void {
    this.turnTowardAngle(
      Math.atan2(
        position.x - this.mesh.position.x,
        position.z - this.mesh.position.z,
      ),
      turnSpeed,
      deltaSeconds,
    );
  }

  private turnTowardAngle(
    target: number,
    turnSpeed: number,
    deltaSeconds: number,
  ): void {
    const difference = normalizeAngle(target - this.mesh.rotation.y);
    const maximumTurn = turnSpeed * deltaSeconds;
    this.mesh.rotation.y = normalizeAngle(
      this.mesh.rotation.y +
        Math.max(-maximumTurn, Math.min(maximumTurn, difference)),
    );
  }

  private die(): void {
    this.state = "dead";
    this.collisionRig.disposeObstacles(this.terrain);
    gameAudio.play("mammothDie", this.mesh.position);
    this.playAnimation("Death", false, 1);
  }

  private showRestPose(): void {
    this.walkSound.setActive(false);
    const walk = this.getAnimation("Walk");
    if (this.currentAnimation === walk && !walk.isPlaying) {
      return;
    }

    this.stopAnimations();
    walk.reset();
    walk.start(true, 1);
    walk.goToFrame(walk.from);
    walk.pause();
    this.currentAnimation = walk;
  }

  private playWalk(speedRatio: number): void {
    this.walkSound.setPlaybackRate(Math.min(1.65, Math.max(0.7, speedRatio)));
    this.walkSound.setActive(true);
    const walk = this.getAnimation("Walk");
    if (this.currentAnimation === walk && walk.isPlaying) {
      walk.speedRatio = speedRatio;
      return;
    }
    this.playAnimation("Walk", true, speedRatio);
  }

  private playAnimation(
    name: MammothAnimationName,
    loop: boolean,
    speedRatio: number,
  ): void {
    if (name !== "Walk") {
      this.walkSound.setActive(false);
    }
    const animation = this.getAnimation(name);
    this.stopAnimations();
    animation.reset();
    animation.start(loop, speedRatio);
    this.currentAnimation = animation;
  }

  private getAnimation(name: MammothAnimationName): AnimationGroup {
    const animation = this.animations.find(
      (group) => group.name === name,
    );
    if (!animation) {
      throw new Error("매머드 애니메이션을 찾을 수 없습니다: " + name);
    }
    return animation;
  }

  private stopAnimations(): void {
    for (const group of this.animations) {
      group.stop(true);
    }
    this.currentAnimation = undefined;
  }

  private randomBetween(minimum: number, maximum: number): number {
    return minimum + (maximum - minimum) * this.nextRandom();
  }

  private nextRandom(): number {
    this.randomState =
      (Math.imul(this.randomState, 1_664_525) + 1_013_904_223) >>> 0;
    return this.randomState / 4_294_967_296;
  }
}

function horizontalDistance(
  first: Readonly<Vector3>,
  second: Readonly<Vector3>,
): number {
  return Math.hypot(first.x - second.x, first.z - second.z);
}

function normalizeAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
