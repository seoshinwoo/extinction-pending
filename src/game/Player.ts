import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import "@babylonjs/loaders/glTF";

export class Player {
  private static readonly moveSpeed = 25;
  private static readonly rotationSpeed = 2.5;

  readonly mesh: TransformNode;
  private readonly animations: readonly AnimationGroup[];
  private currentAnimation?: AnimationGroup;

  private constructor(
    mesh: TransformNode,
    animations: readonly AnimationGroup[],
  ) {
    this.mesh = mesh;
    this.animations = animations;
  }

  static async create(scene: Scene): Promise<Player> {
    const result = await ImportMeshAsync("/models/Trex_bighead.glb", scene);
    const model = result.meshes[0];
    const playerRoot = new TransformNode("player", scene);
    model.parent = playerRoot;
    const player = new Player(playerRoot, result.animationGroups);

    player.mesh.position = Vector3.Zero();
    player.mesh.rotation.y = Math.PI;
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
    animation.start(loop);
    this.currentAnimation = animation;
  }

  update(
    forwardAxis: number,
    turnAxis: number,
    deltaSeconds: number,
  ): void {
    this.mesh.rotation.y +=
      turnAxis * Player.rotationSpeed * deltaSeconds;

    if (forwardAxis === 0) {
      this.play("TRex_Idle");
      return;
    }

    const rotation = this.mesh.rotation.y;
    const forwardDirection = new Vector3(
      Math.sin(rotation),
      0,
      Math.cos(rotation),
    );

    this.mesh.position.addInPlace(
      forwardDirection.scale(
        forwardAxis * Player.moveSpeed * deltaSeconds,
      ),
    );
    this.play("TRex_Walk");
  }
}
