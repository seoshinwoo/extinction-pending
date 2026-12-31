import type { TerrainSurface } from "./Terrain";

export function createReliefMap(
  terrain: TerrainSurface, color: (height: number, slope: number) => [number, number, number],
) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const size = 440;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const { minX, maxZ } = terrain.playableBounds;
  const scale = terrain.mapSize / size;
  // Relief shading is sampled from the very same triangles used by the player.
  const relief = ctx.createImageData(size, size);
  const heights = new Float32Array(size);
  for (let row = 0; row < size; row++) {
    let last = 0;
    for (let col = 0; col < size; col++) {
      const y = terrain.getHeightAt(minX + col * scale, maxZ - row * scale);
      const slope = (row ? heights[col] - y : 0) + (col ? last - y : 0);
      const pixel = (row * size + col) * 4;
      const [r, g, b] = color(y, slope);
      relief.data[pixel] = r;
      relief.data[pixel + 1] = g;
      relief.data[pixel + 2] = b;
      relief.data[pixel + 3] = 255;
      last = heights[col] = y;
    }
  }
  ctx.putImageData(relief, 0, 0);
  return { canvas, ctx, minX, maxZ, scale };
}
