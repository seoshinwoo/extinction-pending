import { Engine } from "@babylonjs/core/Engines/engine";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Scene } from "@babylonjs/core/scene";
import { trexSkinController } from "../skins/applyTrexSkin";
import type { SkinCatalog } from "../skins/trex";
import { trexFiles, type Appearance } from "./Appearance";
import { Input } from "./Input";
import { gameAudio } from "./GameAudio";
import { PLAYABLE_BOUNDS } from "./MapLayout";
import type { MapDefinition } from "./MapDefinition";
import { Player } from "./Player";
import { createWorld } from "./World";

type GameState = "playing" | "completed";

export class Game {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly input: Input;
  private readonly staminaMeter: HTMLElement;
  private readonly staminaFill: HTMLElement;
  private readonly healthMeter: HTMLElement;
  private readonly healthFill: HTMLElement;
  private readonly testMapSurface: HTMLButtonElement;
  private readonly testMapPlayer: HTMLElement;
  private minimap?: HTMLElement;
  private testMapBounds = PLAYABLE_BOUNDS;
  private player?: Player;
  private camera?: ArcRotateCamera;
  private gameState: GameState = "playing";
  private paused = false;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.input = new Input(canvas);
    this.staminaMeter = document.querySelector(
      ".player-status__meter--stamina",
    )!;
    this.staminaFill = document.querySelector(
      ".player-status__fill--stamina",
    )!;
    this.healthMeter = document.querySelector(
      ".player-status__meter--health",
    )!;
    this.healthFill = document.querySelector(
      ".player-status__fill--health",
    )!;
    this.testMapSurface = document.querySelector(".test-map__surface")!;
    this.testMapPlayer = document.querySelector(".test-map__player")!;
  }

  async start(
    map: MapDefinition,
    custom?: { appearance: Appearance; catalog: SkinCatalog },
  ): Promise<void> {
    const world = await createWorld(this.scene, map);
    this.camera = world.camera;
    const player = await Player.create(
      this.scene, world.terrain, world.shadows,
      world.traversal, world.spawn,
    );
    this.player = player;
    this.updatePlayerStatus(player);
    this.testMapBounds = world.terrain.playableBounds;
    this.minimap = world.minimap;
    if (this.minimap) {
      this.minimap.setAttribute("aria-hidden", "true");
      this.testMapSurface.prepend(this.minimap);
    }
    this.updateTestMapPlayer(player);
    world.camera.setTarget(player.cameraTarget, false, false, true);
    player.mesh
      .getChildMeshes()
      .forEach((mesh) => world.shadows.addShadowCaster(mesh));
    if (custom) {
      const { appearance, catalog } = custom;
      const meshes = this.player.mesh.getChildMeshes();
      const results = await Promise.allSettled([
        appearance.skin && trexSkinController(meshes, catalog, trexFiles.read)(appearance.skin),
        appearance.hat && this.player.hat.equip(appearance.hat),
      ]);
      for (const result of results) {
        if (result.status === "rejected") console.warn("Could not load player appearance.", result.reason);
      }
    }

    this.testMapSurface.disabled = false;
    this.testMapSurface.addEventListener("click", this.teleportFromTestMap);
    window.addEventListener("resize", this.resize);
    this.engine.resize();
    document.body.dataset.gameState = this.gameState;

    const complete = () => this.completeGame(world.camera);
    this.engine.runRenderLoop(() => {
      if (this.paused) {
        return;
      }
      const elapsed = this.engine.getDeltaTime() / 1000;
      const deltaSeconds = Math.min(elapsed, world.maxDeltaSeconds ?? Infinity);
      if (this.gameState === "playing") {
        gameAudio.updateListener(player.mesh.position);
        world.beforePlayerUpdate?.(deltaSeconds, player);
        const playerAttack = player.update(
          this.input.getMovementDirection(world.camera.alpha),
          this.input.isSprinting(),
          this.input.consumeAttackPressed(),
          deltaSeconds,
        );
        world.update?.(deltaSeconds, player, playerAttack, complete);
        this.updateTestMapPlayer(player);
        this.updatePlayerStatus(player);
      }
      world.animate?.(deltaSeconds);
      this.scene.render();
    });
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) {
      return;
    }

    this.paused = paused;
    const playing = this.gameState === "playing";
    this.input.setEnabled(!paused && playing);
    this.testMapSurface.disabled = paused || !playing;
    gameAudio.setPaused(paused);

    if (paused) {
      this.camera?.detachControl();
    } else {
      this.scene.resetLastAnimationTimeFrame();
      this.engine.resize();
      if (playing) {
        this.camera?.attachControl(this.engine.getRenderingCanvas(), true);
      }
    }

    document.body.dataset.gameState = paused ? "paused" : this.gameState;
  }

  dispose(): void {
    this.minimap?.remove();
    this.testMapSurface.removeEventListener("click", this.teleportFromTestMap);
    window.removeEventListener("resize", this.resize);
    this.input.dispose();
    this.engine.dispose();
  }

  private resize = (): void => {
    if (!this.paused) {
      this.engine.resize();
    }
  };

  private updatePlayerStatus(player: Player): void {
    const staminaRatio = player.stamina / player.maxStamina;
    const healthRatio = player.health / player.maxHealth;

    this.staminaFill.style.transform = `scaleX(${staminaRatio})`;
    this.healthFill.style.transform = `scaleX(${healthRatio})`;
    this.staminaMeter.setAttribute(
      "aria-valuenow",
      String(Math.round(player.stamina)),
    );
    this.healthMeter.setAttribute(
      "aria-valuenow",
      String(player.health),
    );
  }

  private updateTestMapPlayer(player: Player): void {
    const { position, rotation } = player.mesh;
    this.setTestMapMarkerPosition(
      this.testMapPlayer,
      position.x,
      position.z,
    );
    // Positive world Z points up on the map, and positive yaw turns clockwise.
    this.testMapPlayer.style.setProperty("--player-heading", `${rotation.y}rad`);
  }

  private setTestMapMarkerPosition(
    marker: HTMLElement,
    x: number,
    z: number,
  ): void {
    const { minX, maxX, minZ, maxZ } = this.testMapBounds;
    marker.style.left = `${((x - minX) / (maxX - minX)) * 100}%`;
    marker.style.top = `${((maxZ - z) / (maxZ - minZ)) * 100}%`;
  }

  private teleportFromTestMap = (event: MouseEvent): void => {
    if (!this.player || this.paused || this.gameState !== "playing") {
      return;
    }

    const surface = this.testMapSurface;
    const bounds = surface.getBoundingClientRect();
    const localX = event.clientX - bounds.left - surface.clientLeft;
    const localY = event.clientY - bounds.top - surface.clientTop;
    const horizontalRatio = Math.max(
      0,
      Math.min(1, localX / surface.clientWidth),
    );
    const verticalRatio = Math.max(
      0,
      Math.min(1, localY / surface.clientHeight),
    );
    const { minX, maxX, minZ, maxZ } = this.testMapBounds;
    const x = minX + horizontalRatio * (maxX - minX);
    const z = maxZ - verticalRatio * (maxZ - minZ);
    this.player.teleportTo(x, z);
    this.updateTestMapPlayer(this.player);
  };

  private completeGame(camera: ArcRotateCamera): void {
    if (this.gameState === "completed") {
      return;
    }

    this.gameState = "completed";
    this.input.setEnabled(false);
    this.player?.play("TRex_Idle");
    camera.detachControl();
    this.testMapSurface.disabled = true;
    document.body.dataset.gameState = this.gameState;
  }

  get isComplete(): boolean {
    return this.gameState === "completed";
  }

  getPlayer(): Player {
    if (!this.player) {
      throw new Error("게임이 아직 시작되지 않았습니다.");
    }

    return this.player;
  }
}
