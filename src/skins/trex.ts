export const trexModel = "models/Trex_bighead.glb";
export const skinRoot = "skins/trex/";

export interface TrexSkin {
  id: string;
  name: string;
  bodyTexture: string | null;
  bodyColor: string;
  bellyColor: string;
  eyeTexture: string;
  eyeUV: number;
  maskEye: boolean;
}

export interface SkinCatalog {
  model: string;
  mouthColor: string;
  toothColor: string;
  bodyRoughness: number;
  eyeRoughness: number;
  skins: TrexSkin[];
}

export interface MaterialStyle {
  name: string;
  color: number[];
  roughness: number;
  texture?: string | null;
  uv?: number;
  mask?: boolean;
}

// glTF's factors are linear, whereas the palette and PNGs are sRGB.
function linear(hex: string) {
  return [1, 3, 5].map((offset) => {
    const v = parseInt(hex.slice(offset, offset + 2), 16);
    return v < 11 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4;
  });
}

export function skinMaterials(catalog: SkinCatalog, id: string): MaterialStyle[] {
  const skin = catalog.skins.find((entry) => entry.id === id);
  if (!skin) throw new Error("알 수 없는 스킨 " + id);
  const roughness = catalog.bodyRoughness;
  return [
    { name: "Pattern", color: linear(skin.bodyColor), roughness, texture: skin.bodyTexture },
    {
      name: "Eyes and claws",
      color: [1, 1, 1],
      roughness: catalog.eyeRoughness,
      texture: skin.eyeTexture,
      uv: skin.eyeUV,
      mask: skin.maskEye,
    },
    { name: "Belly", color: linear(skin.bellyColor), roughness },
    { name: "Mouth", color: linear(catalog.mouthColor), roughness },
    { name: "Ivory", color: linear(catalog.toothColor), roughness },
  ];
}

export type ReadAsset = (key: string) => Promise<Uint8Array>;

export function loadTrexFiles(resolve: (key: string) => string) {
  const read: ReadAsset = async (key) => {
    const response = await fetch(resolve(key));
    if (!response.ok) throw new Error("공룡 파일을 열 수 없습니다. " + key);
    return new Uint8Array(await response.arrayBuffer());
  };
  return {
    read,
    async catalog(): Promise<SkinCatalog> {
      const bytes = await read(skinRoot + "skins.json");
      return JSON.parse(new TextDecoder().decode(bytes));
    },
  };
}
