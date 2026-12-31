import type { Skeleton } from "@babylonjs/core/Bones/skeleton";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { MorphTarget } from "@babylonjs/core/Morph/morphTarget";
import { hats } from "./HatCatalog";

export class PlayerHat {
  private readonly mount: TransformNode;
  private readonly shadows?: ShadowGenerator;
  private current?: AssetContainer;
  private readonly contactTargets: MorphTarget[] = [];
  private request = 0;

  constructor(skeleton: Skeleton, playerRoot: TransformNode, shadows?: ShadowGenerator) {
    this.shadows = shadows;
    const headBone = skeleton.bones.find((bone) => bone.name === "Head")!;
    const neckBone = headBone.getParent()!;
    const head = headBone.getTransformNode()!;
    const neck = neckBone.getTransformNode()!;
    const scene = head.getScene();
    const mount = new TransformNode("hat-mount", scene);
    this.mount = mount;
    mount.parent = head;
    mount.rotationQuaternion = Quaternion.Identity();
    const headBind = headBone.getAbsoluteInverseBindMatrix();
    headBind.decompose(mount.scaling, mount.rotationQuaternion);

    // The scalp between the two top vertices of Trex_bighead is skinned
    // to both joints. Blend only the contact point so the hat stays rigid.
    const crown = new Vector3(0, 17.62, 11.84);
    const headPoint = Vector3.TransformCoordinates(crown, headBind);
    const neckPoint = Vector3.TransformCoordinates(crown, neckBone.getAbsoluteInverseBindMatrix());
    const neckInHead = new Vector3();
    const inverseHead = Matrix.Identity();
    mount.position.copyFrom(headPoint);
    const observer = scene.onBeforeRenderObservable.add(() => {
      if (!this.current) return;
      head.computeWorldMatrix(true).invertToRef(inverseHead);
      Vector3.TransformCoordinatesToRef(neckPoint, neck.getWorldMatrix(), neckInHead);
      Vector3.TransformCoordinatesToRef(neckInHead, inverseHead, neckInHead);
      Vector3.LerpToRef(headPoint, neckInHead, 0.09, mount.position);

      // The death clip lands on the dinosaur's right side. Fold the exposed
      // edge against the floor as the crown descends, in unscaled model units.
      mount.computeWorldMatrix(true);
      // Babylon puts the preview's glTF reflection sign on the Y scale.
      const height = (mount.absolutePosition.y - playerRoot.absolutePosition.y)
        / Math.abs(playerRoot.absoluteScaling.y);
      const contact = Math.max(0, Math.min(1, (9 - height) / 4));
      for (const target of this.contactTargets) target.influence = contact;
    });
    mount.onDisposeObservable.addOnce(() => observer.remove());
  }

  async equip(id: string): Promise<void> {
    const request = ++this.request;
    const scene = this.mount.getScene();
    if (!hats.some(([key]) => key === id)) {
      this.remove();
      return;
    }
    const asset = await LoadAssetContainerAsync(
      `${import.meta.env.BASE_URL}models/hats-lowpoly/${id}.glb`,
      scene,
    );
    if (request !== this.request || this.mount.isDisposed()) {
      asset.dispose();
      return;
    }

    this.remove();
    asset.addAllToScene();
    const root = asset.meshes[0];
    // The parent GLB already converts glTF coordinates to Babylon's axes.
    root.rotationQuaternion = Quaternion.Identity();
    root.scaling.setAll(1);
    root.parent = this.mount;
    for (const mesh of asset.meshes) {
      const target = mesh.morphTargetManager?.getTargetByName("GroundContact");
      if (target) this.contactTargets.push(target);
    }
    this.shadows?.addShadowCaster(root);
    this.current = asset;
  }

  private remove(): void {
    if (this.current) {
      this.shadows?.removeShadowCaster(this.current.meshes[0]);
      this.contactTargets.length = 0;
      this.current.dispose();
      this.current = undefined;
    }
  }
}
