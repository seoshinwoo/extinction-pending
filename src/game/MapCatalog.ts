import type { MapDefinition } from "./MapDefinition";

export const maps = Object.entries(import.meta.glob<MapDefinition>("./maps/*/map.ts", {
  eager: true,
  import: "default",
})).map(([path, definition]) => ({
  ...definition,
  id: path.split("/")[2],
})).sort((a, b) =>
  (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id),
);

if (maps.length === 0) throw new Error("No playable maps found.");
