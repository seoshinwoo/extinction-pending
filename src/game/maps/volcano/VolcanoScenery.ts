import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { sceneryModel, species, type Species } from "../../SceneryModels";
import { Batch, type SceneryProp } from "../../Scenery";
import { createRandom, smoothstep } from "../../MapLayout";
import { PLAYER_START_POSITION, ashCover, trailDistance } from "./VolcanoLayout";
import type { TerrainSurface } from "../../Terrain";

type Prop = SceneryProp<Species>;

const CELL = 360;
const FAR = 4300;
const DISTANT_TREES = new Set<Species>(["acacia", "gold", "pine", "cycad"]);
const LOW = new Set<Species>(["fern", "berry", "bush", "grass", "flowers", "gravel"]);

function cellKey(i: number, j: number): number {
  return i * 100 + j;
}

export class Scenery {
  private readonly terrain: TerrainSurface;
  private readonly cells = new Map<number, Prop[]>();
  private readonly herbs = new Map<number, Prop[]>();

  constructor(terrain: TerrainSurface) {
    this.terrain = terrain;
  }

  place(
    kind: Species,
    x: number,
    z: number,
    yaw: number,
    width: number,
    height = width,
    depth = width,
    y = this.terrain.getHeightAt(x, z),
  ): void {
    const key = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key)!.push({ kind, x, y, z, yaw, width, height, depth });
  }

  // Small decorations are regenerated from cell coordinates when revisiting
  // a region. No map-wide grass buffer and no collision cost per blade.
  private groundCover(i: number, j: number): Prop[] {
    const key = cellKey(i, j);
    const cached = this.herbs.get(key);
    if (cached) return cached;
    const plants: Prop[] = [];
    const random = createRandom(key ^ 0x37a91);
    for (let patch = 0; patch < 113; patch++) {
      const px = (i + random()) * CELL;
      const pz = (j + random()) * CELL;
      const trail = trailDistance(px, pz);
      const ash = ashCover(px, pz);
      if (random() < ash * 0.91) continue;
      const gravel = trail < 22 + random() * 30 || ash > 0.7;
      if (gravel && random() < 0.8) continue;
      const flower = !gravel && random() < 0.14;
      const count = gravel ? 1 : 1 + Math.floor(random() * 3);
      for (let n = 0; n < count; n++) {
        const x = px + random() * 16 - 8;
        const z = pz + random() * 16 - 8;
        const size = 0.55 + random() * 0.72;
        if (gravel && Math.hypot(x - PLAYER_START_POSITION.x, z - PLAYER_START_POSITION.z) < 43)
          continue;
        plants.push({
          kind: gravel ? "gravel" : flower && n === 0 ? "flowers" : "grass",
          x,
          z,
          y: this.terrain.getHeightAt(x, z),
          yaw: random() * 6.28,
          width: size,
          height: size,
          depth: size,
        });
      }
    }
    this.herbs.set(key, plants);
    return plants;
  }

  render(scene: Scene, shadows?: ShadowGenerator): void {
    const material = new StandardMaterial("landscape-matte", scene);
    material.specularColor.setAll(0);
    const near = new Map<Species, Batch>();
    const far = new Map<Species, Batch>();
    for (const kind of species) {
      const mesh = sceneryModel(scene, kind);
      near.set(kind, new Batch(mesh, material));
      if (kind !== "grass" && kind !== "gravel" && kind !== "ridge") {
        shadows?.addShadowCaster(mesh);
      }
      if (DISTANT_TREES.has(kind)) {
        far.set(kind, new Batch(sceneryModel(scene, kind, true), material));
      }
    }

    const previousTarget = new Vector3(Infinity, 0, 0);
    scene.onBeforeRenderObservable.add(() => {
      const camera = scene.activeCamera;
      if (!(camera instanceof ArcRotateCamera)) return;
      const target = camera.getTarget();
      if (Vector3.DistanceSquared(previousTarget, target) < 16) return;
      previousTarget.copyFrom(target);

      const cx = Math.floor(target.x / CELL);
      const cz = Math.floor(target.z / CELL);
      const extent = Math.ceil(FAR / CELL);
      for (let i = cx - extent; i <= cx + extent; i++) {
        for (let j = cz - extent; j <= cz + extent; j++) {
          const key = cellKey(i, j);
          const cell = this.cells.get(key);
          const delta = Math.max(Math.abs(i - cx), Math.abs(j - cz));
          if (delta <= 3) {
            for (const p of this.groundCover(i, j)) {
              const d = Math.hypot(p.x - target.x, p.z - target.z);
              if (d < 660) near.get(p.kind)!.add(p, 1 - smoothstep(420, 660, d));
            }
          }
          if (!cell) continue;
          for (const p of cell) {
            const dx = p.x - target.x;
            const dz = p.z - target.z;
            const d2 = dx * dx + dz * dz;
            if (d2 > FAR * FAR) continue;
            if (LOW.has(p.kind)) {
              if (d2 < 1200 ** 2)
                near.get(p.kind)!.add(p, 1 - smoothstep(880, 1200, Math.sqrt(d2)));
              continue;
            }
            // Keep nearby props in the scene even when they occlude the player.
            const batch = d2 > 1300 ** 2 ? far.get(p.kind) : undefined;
            (batch ?? near.get(p.kind)!).add(p, 1);
          }
        }
      }
      for (const key of this.herbs.keys()) {
        const i = Math.round(key / 100);
        const j = key - i * 100;
        if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) > 3) this.herbs.delete(key);
      }
      for (const batch of near.values()) batch.upload();
      for (const batch of far.values()) batch.upload();
    });
  }
}
