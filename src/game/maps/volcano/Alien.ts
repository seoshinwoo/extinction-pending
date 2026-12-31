import type { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Observable } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import { HitFlash, isMeleeAttackHit } from "../../Combat";
import type { MeleeAttack } from "../../Combat";
import { CollisionRig } from "../../CollisionRig";
import type { CollisionRigSegment } from "../../CollisionRig";
import { gameAudio } from "../../GameAudio";
import type { Player } from "../../Player";
import { VOLCANO_POSITION } from "./VolcanoLayout";
import type { TerrainSurface } from "../../Terrain";

const MAXIMUM_HEALTH = 5;
const ENCOUNTER_TRIGGER_RANGE = 650;
const WAIT_DURATION_SECONDS = 2;
const WAIT_TURN_SPEED = 1.8;
const DASH_TURN_SPEED = 5;
const DASH_SPEED = 360;
const DASH_ANIMATION_SPEED = 2.1;
const DASH_STOP_DISTANCE = 36;
const DASH_MAXIMUM_DURATION_SECONDS = 2.5;
const DASH_STUCK_DURATION_SECONDS = 0.35;
const MOVEMENT_STEP = 4;
const PUNCH_DURATION_SECONDS = 0.9167;
const PUNCH_HIT_TIME_SECONDS = 0.45;
const PUNCH_DAMAGE = 4;
const PUNCH_RANGE = 15;
const PUNCH_HALF_ANGLE_COSINE = Math.cos(Math.PI / 3);
const UFO_COLLISION_CLEARANCE = 55;
const UNUSED_ASSET_MESHES = new Set(["Cube", "Icosphere"]);
const ALIEN_COLLISION_SEGMENTS = [
  { start: "Hips", end: "Abdomen", radius: 7, samples: 2 },
  { start: "Abdomen", end: "Torso", radius: 8, samples: 2 },
  { start: "Torso", end: "Neck", radius: 7, samples: 2 },
  { start: "Neck", end: "Head", radius: 10, samples: 2 },
  { start: "Shoulder.L", end: "UpperArm.L", radius: 3.5, samples: 2 },
  { start: "UpperArm.L", end: "LowerArm.L", radius: 3.25, samples: 2 },
  { start: "LowerArm.L", end: "Palm.L", radius: 3, samples: 2 },
  { start: "Shoulder.R", end: "UpperArm.R", radius: 3.5, samples: 2 },
  { start: "UpperArm.R", end: "LowerArm.R", radius: 3.25, samples: 2 },
  { start: "LowerArm.R", end: "Palm.R", radius: 3, samples: 2 },
  { start: "Hips", end: "UpperLeg.L", radius: 4.5, samples: 2 },
  { start: "UpperLeg.L", end: "LowerLeg.L", radius: 4.25, samples: 2 },
  { start: "LowerLeg.L", end: "Foot.L", radius: 3.75, samples: 2 },
  { start: "Hips", end: "UpperLeg.R", radius: 4.5, samples: 2 },
  { start: "UpperLeg.R", end: "LowerLeg.R", radius: 4.25, samples: 2 },
  { start: "LowerLeg.R", end: "Foot.R", radius: 3.75, samples: 2 },
] as const satisfies readonly CollisionRigSegment[];

type AlienAnimationName =
  | "Alien_Idle"
  | "Alien_Run"
  | "Alien_Punch"
  | "Alien_Death";

type AlienBehaviorState =
  | "dormant"
  | "waiting"
  | "dashing"
  | "punching"
  | "dead";

/** The UFO guardian: telegraphed pause, committed dash, then a short punch. */
export class Alien {
  readonly mesh: TransformNode;
  readonly onDefeatedObservable = new Observable<Alien>();
  private readonly animations: readonly AnimationGroup[];
  private readonly attackOrigin: TransformNode;
  private readonly collisionRig: CollisionRig;
  private readonly terrain: TerrainSurface;
  private readonly hitFlash: HitFlash;
  private readonly encounterAnchor: Vector3;
  private readonly groundOffset: number;
  private readonly dashTarget = new Vector3();
  private currentAnimation?: AnimationGroup;
  private currentHealth = MAXIMUM_HEALTH;
  private state: AlienBehaviorState = "dormant";
  private stateElapsedSeconds = 0;
  private stuckSeconds = 0;
  private punchHitDelivered = false;

  private constructor(
    mesh: TransformNode,
    animations: readonly AnimationGroup[],
    attackOrigin: TransformNode,
    collisionRig: CollisionRig,
    terrain: TerrainSurface,
    hitFlash: HitFlash,
    encounterAnchor: Vector3,
    groundOffset: number,
  ) {
    this.mesh = mesh;
    this.animations = animations;
    this.attackOrigin = attackOrigin;
    this.collisionRig = collisionRig;
    this.terrain = terrain;
    this.hitFlash = hitFlash;
    this.encounterAnchor = encounterAnchor;
    this.groundOffset = groundOffset;
  }

  static async create(
    scene: Scene,
    terrain: TerrainSurface,
    shadows: ShadowGenerator,
    ufo: TransformNode,
  ): Promise<Alien> {
    const result = await ImportMeshAsync(
      `${import.meta.env.BASE_URL}models/alien.glb`,
      scene,
    );

    for (const mesh of result.meshes) {
      if (UNUSED_ASSET_MESHES.has(mesh.name)) {
        mesh.dispose(false, true);
      }
    }
    for (const light of result.lights) {
      light.dispose();
    }

    const alien = new TransformNode("ufo-alien", scene);
    const importedNodes = [...result.meshes, ...result.transformNodes];
    for (const node of importedNodes) {
      if (!node.isDisposed() && !node.parent) {
        node.parent = alien;
      }
    }

    const alienBounds = alien.getHierarchyBoundingVectors();
    const groundOffset = -alienBounds.min.y;
    const ufoBounds = ufo.getHierarchyBoundingVectors();
    const ufoCenter = new Vector3(
      (ufoBounds.min.x + ufoBounds.max.x) / 2,
      (ufoBounds.min.y + ufoBounds.max.y) / 2,
      (ufoBounds.min.z + ufoBounds.max.z) / 2,
    );
    const ufoRadius =
      Math.max(
        ufoBounds.max.x - ufoBounds.min.x,
        ufoBounds.max.z - ufoBounds.min.z,
      ) / 2;
    const towardVolcano = new Vector3(
      VOLCANO_POSITION.x - ufoCenter.x,
      0,
      VOLCANO_POSITION.z - ufoCenter.z,
    ).normalize();
    const frontDistance = ufoRadius + UFO_COLLISION_CLEARANCE;
    const targetX = ufoCenter.x + towardVolcano.x * frontDistance;
    const targetZ = ufoCenter.z + towardVolcano.z * frontDistance;

    alien.position.set(
      targetX,
      terrain.getHeightAt(targetX, targetZ) + groundOffset,
      targetZ,
    );
    alien.rotation.y = Math.atan2(
      VOLCANO_POSITION.x - targetX,
      VOLCANO_POSITION.z - targetZ,
    );
    alien.computeWorldMatrix(true);

    for (const mesh of result.meshes) {
      if (!mesh.isDisposed() && mesh.getTotalVertices() > 0) {
        shadows.addShadowCaster(mesh);
      }
    }

    const attackOrigin = result.transformNodes.find(
      (node) => node.name === "Palm.R",
    );
    if (!attackOrigin) {
      throw new Error(
        "외계인 공격 기준점을 찾을 수 없습니다: Palm.R",
      );
    }
    for (const name of [
      "Alien_Idle",
      "Alien_Run",
      "Alien_Punch",
      "Alien_Death",
    ] as const satisfies readonly AlienAnimationName[]) {
      if (!result.animationGroups.some((group) => group.name === name)) {
        throw new Error(`외계인 애니메이션을 찾을 수 없습니다: ${name}`);
      }
    }

    const collisionRig = new CollisionRig(
      result.transformNodes,
      ALIEN_COLLISION_SEGMENTS,
    );
    const combatant = new Alien(
      alien,
      result.animationGroups,
      attackOrigin,
      collisionRig,
      terrain,
      new HitFlash(result.meshes),
      ufoCenter,
      groundOffset,
    );
    combatant.playAnimation("Alien_Idle", true, 1);
    collisionRig.resolveRoot(alien, terrain);
    combatant.placeOnGround();
    collisionRig.syncObstacles(terrain);

    alien.onDisposeObservable.addOnce(() => {
      combatant.state = "dead";
      collisionRig.disposeObstacles(terrain);
      combatant.onDefeatedObservable.clear();
    });
    return combatant;
  }

  update(deltaSeconds: number, player: Player): void {
    const simulationDelta = Math.min(0.1, Math.max(0, deltaSeconds));
    this.hitFlash.update(simulationDelta);
    if (this.state === "dead") {
      return;
    }

    switch (this.state) {
      case "dormant":
        if (this.isPlayerInEncounterRange(player)) {
          gameAudio.play("alienEncounter", this.mesh.position);
          this.beginWait();
          this.updateWait(simulationDelta, player);
        }
        break;
      case "waiting":
        this.updateWait(simulationDelta, player);
        break;
      case "dashing":
        this.updateDash(simulationDelta);
        break;
      case "punching":
        this.updatePunch(simulationDelta, player);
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

  private updateWait(deltaSeconds: number, player: Player): void {
    this.stateElapsedSeconds += deltaSeconds;
    this.turnTowardPosition(
      player.mesh.position,
      WAIT_TURN_SPEED,
      deltaSeconds,
    );
    if (this.stateElapsedSeconds >= WAIT_DURATION_SECONDS) {
      this.beginDash(player);
    }
  }

  private updateDash(deltaSeconds: number): void {
    this.stateElapsedSeconds += deltaSeconds;
    this.turnTowardPosition(
      this.dashTarget,
      DASH_TURN_SPEED,
      deltaSeconds,
    );

    const arrived = this.moveTowardDashTarget(deltaSeconds);
    if (
      arrived ||
      this.stuckSeconds >= DASH_STUCK_DURATION_SECONDS ||
      this.stateElapsedSeconds >= DASH_MAXIMUM_DURATION_SECONDS
    ) {
      this.beginPunch();
    }
  }

  private updatePunch(deltaSeconds: number, player: Player): void {
    this.stateElapsedSeconds += deltaSeconds;
    if (
      !this.punchHitDelivered &&
      this.stateElapsedSeconds >= PUNCH_HIT_TIME_SECONDS
    ) {
      this.punchHitDelivered = true;
      const rotation = this.mesh.rotation.y;
      this.attackOrigin.computeWorldMatrix(true);
      const attack: MeleeAttack = {
        origin: this.attackOrigin.getAbsolutePosition().clone(),
        direction: new Vector3(Math.sin(rotation), 0, Math.cos(rotation)),
        range: PUNCH_RANGE,
        halfAngleCosine: PUNCH_HALF_ANGLE_COSINE,
        damage: PUNCH_DAMAGE,
      };
      const hit = player.hazardCollisionSpheres.some((sphere) =>
        isMeleeAttackHit(attack, sphere.center, sphere.radius),
      );
      if (hit) {
        player.takeDamage(attack.damage);
      }
    }

    if (this.stateElapsedSeconds >= PUNCH_DURATION_SECONDS) {
      this.beginWait();
    }
  }

  private beginWait(): void {
    this.state = "waiting";
    this.stateElapsedSeconds = 0;
    this.stuckSeconds = 0;
    this.playAnimation("Alien_Idle", true, 1);
  }

  private beginDash(player: Player): void {
    this.state = "dashing";
    this.stateElapsedSeconds = 0;
    this.stuckSeconds = 0;
    this.dashTarget.copyFrom(player.mesh.position);
    gameAudio.play("alienDash", this.mesh.position);
    this.playAnimation("Alien_Run", true, DASH_ANIMATION_SPEED);
  }

  private beginPunch(): void {
    this.state = "punching";
    this.stateElapsedSeconds = 0;
    this.stuckSeconds = 0;
    this.punchHitDelivered = false;
    this.playAnimation("Alien_Punch", false, 1);
  }

  private moveTowardDashTarget(deltaSeconds: number): boolean {
    const distanceToTarget = horizontalDistance(
      this.mesh.position,
      this.dashTarget,
    );
    const requestedDistance = Math.min(
      DASH_SPEED * deltaSeconds,
      Math.max(0, distanceToTarget - DASH_STOP_DISTANCE),
    );
    if (requestedDistance <= 0.0001) {
      this.stuckSeconds = 0;
      return true;
    }

    const steps = Math.max(
      1,
      Math.ceil(requestedDistance / MOVEMENT_STEP),
    );
    const stepDistance = requestedDistance / steps;
    const startX = this.mesh.position.x;
    const startZ = this.mesh.position.z;

    for (let step = 0; step < steps; step += 1) {
      this.mesh.position.x +=
        Math.sin(this.mesh.rotation.y) * stepDistance;
      this.mesh.position.z +=
        Math.cos(this.mesh.rotation.y) * stepDistance;
      this.terrain.constrainPosition(this.mesh.position);
      this.placeOnGround();
      this.collisionRig.resolveRoot(this.mesh, this.terrain);
      this.terrain.constrainPosition(this.mesh.position);
      this.placeOnGround();
    }

    const actualDistance = Math.hypot(
      this.mesh.position.x - startX,
      this.mesh.position.z - startZ,
    );
    const blocked = actualDistance < requestedDistance * 0.2;
    this.stuckSeconds = blocked
      ? this.stuckSeconds + deltaSeconds
      : 0;
    return (
      horizontalDistance(this.mesh.position, this.dashTarget) <=
      DASH_STOP_DISTANCE + 0.5
    );
  }

  private isPlayerInEncounterRange(player: Player): boolean {
    return (
      Math.min(
        horizontalDistance(this.mesh.position, player.mesh.position),
        horizontalDistance(this.encounterAnchor, player.mesh.position),
      ) <= ENCOUNTER_TRIGGER_RANGE
    );
  }

  private turnTowardPosition(
    position: Readonly<Vector3>,
    turnSpeed: number,
    deltaSeconds: number,
  ): void {
    const targetHeading = Math.atan2(
      position.x - this.mesh.position.x,
      position.z - this.mesh.position.z,
    );
    const difference = normalizeAngle(targetHeading - this.mesh.rotation.y);
    const maximumTurn = turnSpeed * deltaSeconds;
    this.mesh.rotation.y = normalizeAngle(
      this.mesh.rotation.y +
        Math.max(-maximumTurn, Math.min(maximumTurn, difference)),
    );
  }

  private placeOnGround(): void {
    this.mesh.position.y =
      this.terrain.getHeightAt(this.mesh.position.x, this.mesh.position.z) +
      this.groundOffset;
  }

  private die(): void {
    this.state = "dead";
    this.collisionRig.disposeObstacles(this.terrain);
    gameAudio.play("alienDie", this.mesh.position);
    this.playAnimation("Alien_Death", false, 1);
    this.onDefeatedObservable.notifyObservers(this);
  }

  private playAnimation(
    name: AlienAnimationName,
    loop: boolean,
    speedRatio: number,
  ): void {
    const animation = this.animations.find((group) => group.name === name);
    if (!animation) {
      throw new Error(`외계인 애니메이션을 찾을 수 없습니다: ${name}`);
    }
    if (
      this.currentAnimation === animation &&
      animation.isPlaying &&
      loop
    ) {
      animation.speedRatio = speedRatio;
      return;
    }

    for (const group of this.animations) {
      group.stop(true);
    }
    animation.reset();
    animation.start(loop, speedRatio);
    this.currentAnimation = animation;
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
