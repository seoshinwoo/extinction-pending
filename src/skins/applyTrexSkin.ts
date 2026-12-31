import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Scene } from "@babylonjs/core/scene";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { skinMaterials, skinRoot, type ReadAsset, type SkinCatalog } from "./trex";

async function loadTexture(scene: Scene, file: string, read: ReadAsset): Promise<Texture> {
  const bytes = await read(skinRoot + file);
  if (scene.isDisposed) throw new Error("공룡 장면이 닫혔습니다.");
  return new Promise((resolve, reject) => {
    const texture = new Texture(null, scene, {
      invertY: false,
      mimeType: "image/png",
      useSRGBBuffer: true,
      samplingMode: Texture.TRILINEAR_SAMPLINGMODE,
      onLoad: () => resolve(texture),
      onError: (message) => {
        texture.dispose();
        reject(new Error(message ?? file));
      },
    });
    texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    texture.updateURL("data:trex/" + file, bytes);
  });
}

// One controller per imported dinosaur. Load first, then commit the complete
// material set together so a slow request cannot overwrite a newer choice.
export function trexSkinController(meshes: AbstractMesh[], catalog: SkinCatalog, read: ReadAsset) {
  const materials = new Map<string, PBRMaterial>();
  for (const { material } of meshes) {
    if (material instanceof PBRMaterial) materials.set(material.name, material);
  }
  const scene = meshes[0].getScene();
  let request = 0;
  return async (id: string) => {
    const version = ++request;
    const updates = skinMaterials(catalog, id).map((style) => {
      const material = materials.get(style.name);
      if (!material) throw new Error("기본 공룡 재질을 찾을 수 없습니다. " + style.name);
      return { style, material };
    });
    const loaded = await Promise.allSettled(
      updates.map(({ style }) => (style.texture ? loadTexture(scene, style.texture, read) : null)),
    );
    const failure = loaded.find((result) => result.status === "rejected");
    if (version !== request || failure || scene.isDisposed) {
      for (const result of loaded) {
        if (result.status === "fulfilled") result.value?.dispose();
      }
      if (version === request && failure) throw failure.reason;
      return false;
    }
    // Green, unskinned players start with baked occlusion switched off.
    for (const mesh of meshes) mesh.useVertexColors = true;
    updates.forEach(({ material, style }, i) => {
      const result = loaded[i];
      if (result.status !== "fulfilled") return;
      const texture = result.value;
      if (texture) {
        texture.coordinatesIndex = style.uv ?? 0;
        texture.hasAlpha = !!style.mask;
      }
      const previous = material.albedoTexture;
      // Wait for the shader matching this UV set and alpha mode. Reusing
      // the plain base shader during compilation would show untextured eyes.
      material.allowShaderHotSwapping = false;
      material.albedoColor = Color3.FromArray(style.color);
      material.roughness = style.roughness;
      material.useAlphaFromAlbedoTexture = !!style.mask;
      material.alphaCutOff = 0.5;
      material.transparencyMode = style.mask
        ? PBRMaterial.PBRMATERIAL_ALPHATEST
        : PBRMaterial.PBRMATERIAL_OPAQUE;
      material.albedoTexture = texture;
      previous?.dispose();
    });
    return true;
  };
}
