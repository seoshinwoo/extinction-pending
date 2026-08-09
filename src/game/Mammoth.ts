import { AnimationGroup } from "@babylonjs/core/Animations/animationGroup";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ImportMeshAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Scene } from "@babylonjs/core/scene";
import "@babylonjs/loaders/glTF";
import type { TerrainSurface } from "./Terrain";

type MammothAnimationName = "Walk" | "Attack" | "Death";

interface MammothAnimationStep {
  name: MammothAnimationName;
  durationSeconds: number;
  loop: boolean;
}

const ANIMATION_SEQUENCE = [
  { name: "Walk", durationSeconds: 3, loop: true },
  { name: "Attack", durationSeconds: 1.6, loop: false },
  { name: "Death", durationSeconds: 2.8, loop: false },
] as const satisfies readonly MammothAnimationStep[];

/** A nearby animation showcase for the original low-poly mammoth asset. */
export class Mammoth {
  readonly mesh: TransformNode;
  private readonly animations: readonly AnimationGroup[];
  private sequenceIndex = 0;
  private sequenceElapsedSeconds = 0;

  private constructor(
    mesh: TransformNode,
    animations: readonly AnimationGroup[],
  ) {
    this.mesh = mesh;
    this.animations = animations;
  }

  static async create(
    scene: Scene,
    terrain: TerrainSurface,
    shadows: ShadowGenerator,
    position: Readonly<Vector3>,
  ): Promise<Mammoth> {
    const result = await ImportMeshAsync("/models/mammoth.glb", scene);
    const model = result.meshes[0];
    const mammothRoot = new TransformNode("mammoth-demo", scene);
    model.parent = mammothRoot;

    mammothRoot.position.copyFrom(position);
    mammothRoot.position.y = terrain.getHeightAt(position.x, position.z);
    // The GLB's forward direction is +Z, so face back toward the T-Rex.
    mammothRoot.rotation.y = Math.PI;

    result.meshes.forEach((mesh) => shadows.addShadowCaster(mesh));

    const mammoth = new Mammoth(mammothRoot, result.animationGroups);
    mammoth.playCurrentAnimation();
    return mammoth;
  }

  update(deltaSeconds: number): void {
    this.sequenceElapsedSeconds += deltaSeconds;

    let currentStep = ANIMATION_SEQUENCE[this.sequenceIndex];
    while (this.sequenceElapsedSeconds >= currentStep.durationSeconds) {
      this.sequenceElapsedSeconds -= currentStep.durationSeconds;
      this.sequenceIndex =
        (this.sequenceIndex + 1) % ANIMATION_SEQUENCE.length;
      this.playCurrentAnimation();
      currentStep = ANIMATION_SEQUENCE[this.sequenceIndex];
    }
  }

  private playCurrentAnimation(): void {
    const step = ANIMATION_SEQUENCE[this.sequenceIndex];
    const animation = this.animations.find(
      (group) => group.name === step.name,
    );

    if (!animation) {
      throw new Error(`매머드 애니메이션을 찾을 수 없습니다: ${step.name}`);
    }

    for (const group of this.animations) {
      group.stop();
    }
    animation.reset();
    animation.start(step.loop, 1);
  }
}
