import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { gameAudio } from "../../GameAudio";
import type { MapContext, MapWorld } from "../../MapDefinition";
import { createRandom } from "../../MapLayout";
import { createReliefMap } from "../../ReliefMap";
import { Terrain } from "../../Terrain";
import { followRidges, TerrainTraversal } from "../../TerrainTraversal";
import { createForest } from "./Forest";
import { jungleHeight, JUNGLE_START, logHeight, LOGS, MUSHROOMS, TEMPLE, writeSoil } from "./JungleLayout";
import { Lightning } from "./Lightning";
import { createLogs } from "./Logs";
import { createMonsoon } from "./Monsoon";
import { createMushrooms } from "./Mushrooms";
import { createTemple } from "./Temple";
import { riverSurface } from "./Water";
import thunder from "./thunder.m4a";

export function createJungle(context: MapContext): MapWorld {
  const { scene, camera, ambient, sunlight } = context;
  scene.fogColor.set(0.29, 0.56, 0.63);
  scene.fogStart = 280;
  scene.fogEnd = 2200;
  ambient.intensity = 0.82;
  ambient.diffuse.set(0.68, 0.87, 1);
  ambient.groundColor.set(0.35, 0.47, 0.47);
  sunlight.diffuse.set(1, 0.94, 0.78);
  sunlight.intensity = 0.96;

  const ground = new StandardMaterial("jungle-soil", scene);
  ground.diffuseTexture = leafLitter(scene);
  ground.specularColor.setAll(0.045);
  const terrain = Terrain.createGround(scene, ground, jungleHeight, writeSoil, riverSurface(context));
  const minimap = jungleMap(terrain);
  // Keep the riverbed intact for water rendering and relief. On this map the
  // player, camera, teleports and lightning all sample the top of the logs too.
  const floor = terrain.getHeightAt.bind(terrain);
  terrain.getHeightAt = (x, z) => Math.max(floor(x, z), logHeight(x, z));
  followRidges(camera, terrain, JUNGLE_START.yaw, 1.42, 175);
  createMonsoon(context);
  createTemple(context, terrain);
  createLogs(context, terrain);
  createForest(context, terrain);
  const lightning = new Lightning(context, terrain, createThunder(scene));
  createMushrooms(context, terrain);

  return {
    terrain, minimap,
    maxDeltaSeconds: 0.1,
    traversal: new JungleTraversal(terrain, { ...JUNGLE_START, yaw: 1.15 }),
    update(dt, player) {
      lightning.update(dt, player);
    },
  };
}

class JungleTraversal extends TerrainTraversal {
  override move(position: Vector3, direction: Vector3, distance: number, dt: number): void {
    const wading = position.y < 0;
    super.move(position, direction, wading ? distance * 0.55 : distance, dt);
  }
}

// Reuse the shared impact voice's range, attenuation, pause and volume controls.
// Each spatial voice plays a single thunderclap, then waits for the next strike.
function createThunder(scene: Scene) {
  const voices = Array.from({ length: 3 }, () => {
    const voice = gameAudio.createSpatialLoop("meteorImpact");
    const audio = voice.element;
    audio.loop = false;
    audio.src = thunder;
    audio.onended = audio.onerror = () => voice.setActive(false);
    scene.onDisposeObservable.addOnce(() => voice.dispose());
    return voice;
  });
  let index = 0;
  return (landing: Vector3) => {
    const voice = voices[index++ % voices.length];
    voice.setActive(false);
    voice.setPosition(landing);
    voice.element.currentTime = 0;
    voice.element.playbackRate = 0.91 + Math.random() * 0.19;
    voice.setActive(true);
  };
}

function leafLitter(scene: Scene): DynamicTexture {
  const texture = new DynamicTexture("leaf-litter", 1024, scene, true);
  const ctx = texture.getContext();
  const random = createRandom(27861);
  ctx.fillStyle = "#f2f2e6";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 6500; i++) {
    const x = random() * 1024, y = random() * 1024;
    const angle = random() * 6.28;
    const r = 2 + 14 * random() ** 4;
    const dx = Math.cos(angle) * r, dy = Math.sin(angle) * r;
    ctx.fillStyle = i % 3 ? "#4f573e54" : "#fff296b0";
    ctx.beginPath();
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dy * 0.41, y - dx * 0.41);
    ctx.lineTo(x + dx, y + dy);
    ctx.lineTo(x - dy * 0.33, y + dx * 0.33);
    ctx.fill();
  }
  texture.update();
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  texture.uScale = texture.vScale = 12;
  return texture;
}

function jungleMap(terrain: Terrain): HTMLCanvasElement {
  const { canvas, ctx, minX, maxZ, scale } = createReliefMap(terrain, (h, slope) => {
    if (h <= 0) return [28, 189, 212];
    const sun = Math.max(-24, Math.min(74, h * 0.37 + slope * 2));
    return [21 + sun, 81 + sun, 55 + sun * 0.55];
  });
  for (const log of LOGS) {
    ctx.save();
    ctx.translate((log.x - minX) / scale, (maxZ - log.z) / scale);
    if (!log.alongZ) ctx.rotate(Math.PI / 2);
    const length = log.halfLength / scale;
    ctx.fillStyle = "#412819";
    ctx.fillRect(-2.5, -length, 5, length * 2);
    ctx.fillStyle = "#fec485";
    ctx.fillRect(-1.5, -length, 3, length * 2);
    ctx.restore();
  }
  for (const site of MUSHROOMS) {
    const x = (site.x - minX) / scale, y = (maxZ - site.z) / scale;
    ctx.fillStyle = "#fff3bb";
    ctx.fillRect(x - 2, y, 4, 5);
    ctx.beginPath();
    ctx.arc(x, y + 1, 5.5, Math.PI, 2 * Math.PI);
    ctx.closePath();
    ctx.fillStyle = "#fc6117";
    ctx.fill();
    ctx.strokeStyle = "#ffe3a1";
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  const x = (TEMPLE.x - minX) / scale, y = (maxZ - TEMPLE.z) / scale;
  for (const [i, color] of ["#ffd25e", "#25322f", "#fbe499", "#0b7566"].entries()) {
    const r = 10 - i * 2.25;
    ctx.fillStyle = color;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  return canvas;
}
