import { Engine } from "@babylonjs/core/Engines/engine";
import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { Input } from "./Input";
import { gameAudio } from "./GameAudio";
import { PLAYABLE_BOUNDS } from "./MapLayout";
import type { MapBounds } from "./MapLayout";
import { MammothHerd } from "./MammothHerd";
import { MeteorSystem } from "./MeteorSystem";
import { Player } from "./Player";
import { VOLCANO_POSITION } from "./Terrain";
import { createWorld } from "./World";

type GameState = "playing" | "completed";

export class Game {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly input: Input;
  private readonly compassRose: HTMLElement;
  private readonly playerCoordinates: HTMLOutputElement;
  private readonly staminaMeter: HTMLElement;
  private readonly staminaFill: HTMLElement;
  private readonly healthMeter: HTMLElement;
  private readonly healthFill: HTMLElement;
  private readonly testMapSurface: HTMLButtonElement;
  private readonly testMapPlayer: HTMLElement;
  private readonly testMapVolcano: HTMLElement;
  private testMapBounds = PLAYABLE_BOUNDS;
  private player?: Player;
  private mammothHerd?: MammothHerd;
  private meteorSystem?: MeteorSystem;
  private camera?: ArcRotateCamera;
  private gameState: GameState = "playing";
  private paused = false;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.input = new Input();
    this.compassRose = document.querySelector(".coordinate-compass__rose")!;
    this.playerCoordinates = document.querySelector(
      ".coordinate-compass__coordinates",
    )!;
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
    this.testMapVolcano = document.querySelector(".test-map__volcano")!;
  }

  async start(): Promise<void> {
    const world = await createWorld(this.scene);
    this.camera = world.camera;
    this.player = await Player.create(this.scene, world.terrain);
    this.updatePlayerStatus(this.player);
    this.configureTestMap(
      world.terrain.playableBounds,
      world.volcano.footprintRadius,
    );
    this.updateTestMapPlayer(this.player);
    world.camera.setTarget(this.player.cameraTarget, false, false, true);
    this.player.mesh
      .getChildMeshes()
      .forEach((mesh) => world.shadows.addShadowCaster(mesh));
    this.mammothHerd = await MammothHerd.create(
      this.scene,
      world.terrain,
      world.shadows,
      world.volcano.footprintRadius,
    );
    this.meteorSystem = await MeteorSystem.create(
      this.scene,
      world.shadows,
      world.terrain,
    );

    this.testMapSurface.disabled = false;
    this.testMapSurface.addEventListener("click", this.teleportFromTestMap);
    window.addEventListener("resize", this.resize);
    this.engine.resize();
    document.body.dataset.gameState = this.gameState;

    this.engine.runRenderLoop(() => {
      if (this.paused) {
        return;
      }
      this.updateCompass(world.camera.alpha);
      const deltaSeconds = this.engine.getDeltaTime() / 1000;
      if (this.gameState === "playing") {
        if (this.player) {
          gameAudio.updateListener(this.player.mesh.position);
          this.meteorSystem?.update(deltaSeconds, this.player.mesh.position);
        }
        const playerAttack = this.player?.update(
          this.input.getForwardAxis(),
          this.input.getTurnAxis(),
          this.input.isSprinting(),
          this.input.consumeAttackPressed(),
          deltaSeconds,
        );
        if (this.player) {
          this.mammothHerd?.update(deltaSeconds, this.player);
          world.alien.update(deltaSeconds, this.player);
          world.volcano.update(deltaSeconds, this.player.mesh.position);
        }
        if (playerAttack) {
          this.mammothHerd?.receiveAttack(playerAttack);
          world.alien.receiveAttack(playerAttack);
        }
        if (this.player) {
          this.updatePlayerCoordinates(this.player.mesh.position);
          this.updateTestMapPlayer(this.player);
          this.updatePlayerStatus(this.player);
          this.player.setHazardContacts(
            world.volcano.getHazardContacts(
              this.player.hazardCollisionSpheres,
            ),
          );
          if (world.ufo.containsEscapePoint(this.player.mesh.position)) {
            this.completeGame(world.camera);
          }
        }
      }
      world.ufo.update(deltaSeconds);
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

  private updateCompass(cameraAlpha: number): void {
    const rotation = cameraAlpha + Math.PI / 2;
    this.compassRose.style.transform = `rotate(${rotation}rad)`;
  }

  private updatePlayerCoordinates(position: Readonly<Vector3>): void {
    this.playerCoordinates.value = `X ${Math.round(position.x)}\nZ ${Math.round(position.z)}`;
  }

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

  private configureTestMap(
    bounds: MapBounds,
    volcanoFootprintRadius: number,
  ): void {
    this.testMapBounds = bounds;
    this.setTestMapMarkerPosition(
      this.testMapVolcano,
      VOLCANO_POSITION.x,
      VOLCANO_POSITION.z,
    );
    const diameter = volcanoFootprintRadius * 2;
    this.testMapVolcano.style.width = `${(diameter / (bounds.maxX - bounds.minX)) * 100}%`;
    this.testMapVolcano.style.height = `${(diameter / (bounds.maxZ - bounds.minZ)) * 100}%`;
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
    this.updatePlayerCoordinates(this.player.mesh.position);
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
    // 추후 UFO 탑승 및 멸종 탈출 엔딩 애니메이션은 이 지점에서 시작합니다.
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
