import { smoothstep } from "../../MapLayout";
import { createReliefMap } from "../../ReliefMap";
import type { Terrain } from "../../Terrain";
import {
  CENTER,
  ENTRANCE,
  LANDMARK,
  TREES,
  gully,
  islandRadius,
  lupineShare,
  rampX,
  rimRadius,
  shoreRadius,
  trailX,
} from "./Layout";

const TAU = Math.PI * 2;
const CANOPIES = ["#ff537a", "#c77bff", "#ff973c"];

export function createMinimap(terrain: Terrain) {
  const { canvas, ctx, minX, maxZ, scale } = createReliefMap(terrain, (height, slope) => {
    const sun = Math.max(-35, Math.min(55, (height - 68) * 0.42 + 3.5 * slope));
    return [104 + sun * 1.6, 146 + sun, 74 + sun * 0.45];
  });
  const X = (x: number) => (x - minX) / scale;
  const Y = (z: number) => (maxZ - z) / scale;
  const size = canvas.width;
  // Keep drifts translucent so the hill shading remains legible. The gully
  // mask picks up all the winding lanes, including their intersections.
  const relief = ctx.getImageData(0, 0, size, size);
  const pixels = relief.data;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const x = minX + col * scale;
      const z = maxZ - row * scale;
      const i = 4 * (row * size + col);
      const lane = 1 - smoothstep(19, 68, gully(x, z));
      const share = lupineShare(x, z);
      const violet = smoothstep(0.53, 0.95, share) * (1 - lane);
      const gold = smoothstep(0.55, 0.96, 1 - share) * (1 - lane);
      pixels[i] += 26 * violet + 80 * gold + 90 * lane;
      pixels[i + 1] += -34 * violet + 28 * gold - 9 * lane;
      pixels[i + 2] += 90 * violet - 14 * gold;
    }
  }
  ctx.putImageData(relief, 0, 0);
  ctx.lineJoin = ctx.lineCap = "round";

  function stroke(color: string, width: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function fill(color: string) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  function disc(x: number, y: number, r: number, color: string) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    fill(color);
  }
  function contour(radius: (angle: number) => number, color: string) {
    ctx.beginPath();
    for (let i = 0; i < 88; i++) {
      const a = (TAU * i) / 88;
      const r = radius(a);
      ctx.lineTo(X(CENTER.x + r * Math.cos(a)), Y(CENTER.z + r * Math.sin(a)));
    }
    ctx.closePath();
    fill(color);
  }

  // Highlight the open south rim and its continuous walking route to shore.
  contour(rimRadius, "#3d345d");
  stroke("#ffe4b2", 4);
  contour((a) => rimRadius(a) - 128, "#716383");
  contour((a) => shoreRadius(a) + 125, "#b59a94");
  ctx.beginPath();
  for (let z = terrain.playableBounds.minZ; z < CENTER.z; z += scale) {
    ctx.lineTo(X(z < ENTRANCE ? trailX(z) : rampX(z)), Y(z));
  }
  stroke("#804936", 7);
  stroke("#ffe89b", 4);
  contour(shoreRadius, "#009eb9");
  stroke("#87fff1", 3.3);
  contour(islandRadius, "#ffe9a4");
  stroke("#235669", 1.8);

  for (const [index, tree] of TREES.entries()) {
    const x = X(tree.x);
    const y = Y(tree.z);
    ctx.fillStyle = "#40234c";
    ctx.fillRect(x - 2.8, y, 5.6, 8.5);
    disc(x, y - 1.7, 7.8, "#40234c");
    disc(x, y - 2.5, 5.8, CANOPIES[index % CANOPIES.length]);
    disc(x - 1.3, y - 5, 2.6, "#ffe6ac");
  }

  function vortex(x: number, y: number, live: boolean) {
    const edge = live ? "#ffe43a" : "#ffeacf";
    disc(x, y, live ? 17 : 15, "#381f48");
    disc(x, y, live ? 14 : 12, live ? "#d42a20" : "#6136aa");
    stroke(edge, live ? 3.8 : 2.3);
    ctx.beginPath();
    for (let i = 0; i <= 50; i++) {
      const angle = (1.6 * TAU * i) / 50;
      const r = ((live ? 10 : 8) * i) / 50;
      ctx.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
    }
    stroke(edge, live ? 3.8 : 3.1);
  }
  vortex(X(LANDMARK.x), Y(LANDMARK.z), false);

  // Only the moving funnel changes. Restore its previous footprint from a
  // single snapshot instead of resampling the terrain every animation frame.
  const base = document.createElement("canvas");
  base.width = base.height = size;
  base.getContext("2d")!.drawImage(canvas, 0, 0);
  let last: { x: number; y: number } | undefined;
  function update(position?: { x: number; z: number }) {
    const next = position && { x: Math.round(X(position.x)), y: Math.round(Y(position.z)) };
    if (last?.x === next?.x && last?.y === next?.y) return;
    if (last) {
      const x = last.x - 20;
      const y = last.y - 20;
      ctx.drawImage(base, x, y, 40, 40, x, y, 40, 40);
    }
    if (next) vortex(next.x, next.y, true);
    last = next;
  }
  return { canvas, update };
}
