import { loadTrexFiles, type SkinCatalog } from "../skins/trex";
import { hats } from "./HatCatalog";

export interface Appearance {
  skin: string;
  hat: string;
}

const storageKey = "extinction-pending.appearance";
export const defaultAppearance: Appearance = { skin: "", hat: "" };
export const trexFiles = loadTrexFiles((key) => import.meta.env.BASE_URL + key);

export function readAppearance(catalog: SkinCatalog): Appearance {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    return {
      skin: catalog.skins.find(({ id }) => id === saved?.skin)?.id ?? "",
      hat: hats.find(([id]) => id === saved?.hat)?.[0] ?? "",
    };
  } catch {
    return defaultAppearance;
  }
}

export function saveAppearance(appearance: Appearance): boolean {
  try {
    localStorage.setItem(storageKey, JSON.stringify(appearance));
    return true;
  } catch {
    return false;
  }
}
