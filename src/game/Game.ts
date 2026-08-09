import { Engine } from "@babylonjs/core/Engines/engine";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Scene } from "@babylonjs/core/scene";
import { Input } from "./Input";
import { Mammoth } from "./Mammoth";
import { MeteorSystem } from "./MeteorSystem";
import { Player } from "./Player";
import { VOLCANO_POSITION } from "./Terrain";
import { createWorld } from "./World";

export class Game {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly input: Input;
  private readonly compassRose: HTMLElement;
  private readonly playerCoordinates: HTMLOutputElement;
  private readonly testMapSurface: HTMLButtonElement;
  private readonly testMapPlayer: HTMLElement;
  private readonly testMapVolcano: HTMLElement;
  private testMapHalfExtent = 1;
  private player?: Player;
  private mammoth?: Mammoth;
  private meteorSystem?: MeteorSystem;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.input = new Input();
    this.compassRose = document.querySelector(".coordinate-compass__rose")!;
    this.playerCoordinates = document.querySelector(
      ".coordinate-compass__coordinates",
    )!;
    this.testMapSurface = document.querySelector(".test-map__surface")!;
    this.testMapPlayer = document.querySelector(".test-map__player")!;
    this.testMapVolcano = document.querySelector(".test-map__volcano")!;
    this.testMapSurface.addEventListener("click", (event) => {
      this.teleportFromTestMap(event);
    });
  }

  async start(): Promise<void> {
    const world = await createWorld(this.scene);
    this.player = await Player.create(this.scene, world.terrain);
    this.configureTestMap(
      world.terrain.playableHalfExtent,
      world.volcano.footprintRadius,
    );
    world.camera.setTarget(this.player.cameraTarget, false, false, true);
    this.player.mesh
      .getChildMeshes()
      .forEach((mesh) => world.shadows.addShadowCaster(mesh));
    this.mammoth = await Mammoth.create(
      this.scene,
      world.terrain,
      world.shadows,
      this.player.mesh.position.add(new Vector3(0, 0, 130)),
    );
    this.meteorSystem = await MeteorSystem.create(
      this.scene,
      world.shadows,
      world.terrain,
    );

    this.engine.runRenderLoop(() => {
      this.updateCompass(world.camera.alpha);
      const deltaSeconds = this.engine.getDeltaTime() / 1000;
      if (this.player) {
        this.meteorSystem?.update(deltaSeconds, this.player.mesh.position);
      }
      this.player?.update(
        this.input.getForwardAxis(),
        this.input.getTurnAxis(),
        deltaSeconds,
      );
      if (this.player) {
        this.updatePlayerCoordinates(this.player.mesh.position);
        this.updateTestMapPlayer(this.player.mesh.position);
      }
      this.mammoth?.update(deltaSeconds);
      if (this.player) {
        world.volcano.update(deltaSeconds, this.player.mesh.position);
        this.player.setHazardContacts(
          world.volcano.getHazardContacts(
            this.player.mesh.position,
            this.player.bodyCollisionRadius,
            this.player.bodyCollisionHeight,
          ),
        );
      }
      this.scene.render();
    });

    window.addEventListener("resize", () => {
      this.engine.resize();
    });
  }

  private updateCompass(cameraAlpha: number): void {
    const rotation = cameraAlpha + Math.PI / 2;
    this.compassRose.style.transform = `rotate(${rotation}rad)`;
  }

  private updatePlayerCoordinates(position: Readonly<Vector3>): void {
    this.playerCoordinates.value = `X ${Math.round(position.x)}\nZ ${Math.round(position.z)}`;
  }

  private configureTestMap(
    halfExtent: number,
    volcanoFootprintRadius: number,
  ): void {
    this.testMapHalfExtent = halfExtent;
    this.setTestMapMarkerPosition(
      this.testMapVolcano,
      VOLCANO_POSITION.x,
      VOLCANO_POSITION.z,
    );
    const volcanoDiameterPercent =
      (volcanoFootprintRadius / halfExtent) * 100;
    this.testMapVolcano.style.width = `${volcanoDiameterPercent}%`;
    this.testMapVolcano.style.height = `${volcanoDiameterPercent}%`;
  }

  private updateTestMapPlayer(position: Readonly<Vector3>): void {
    this.setTestMapMarkerPosition(
      this.testMapPlayer,
      position.x,
      position.z,
    );
  }

  private setTestMapMarkerPosition(
    marker: HTMLElement,
    x: number,
    z: number,
  ): void {
    marker.style.left = `${((x + this.testMapHalfExtent) / (this.testMapHalfExtent * 2)) * 100}%`;
    marker.style.top = `${((this.testMapHalfExtent - z) / (this.testMapHalfExtent * 2)) * 100}%`;
  }

  private teleportFromTestMap(event: MouseEvent): void {
    if (!this.player) {
      return;
    }

    const bounds = this.testMapSurface.getBoundingClientRect();
    const horizontalRatio = Math.max(
      0,
      Math.min(1, (event.clientX - bounds.left) / bounds.width),
    );
    const verticalRatio = Math.max(
      0,
      Math.min(1, (event.clientY - bounds.top) / bounds.height),
    );
    const x = (horizontalRatio * 2 - 1) * this.testMapHalfExtent;
    const z = (1 - verticalRatio * 2) * this.testMapHalfExtent;
    this.player.teleportTo(x, z);
    this.updatePlayerCoordinates(this.player.mesh.position);
    this.updateTestMapPlayer(this.player.mesh.position);
  }

  getPlayer(): Player {
    if (!this.player) {
      throw new Error("게임이 아직 시작되지 않았습니다.");
    }

    return this.player;
  }
}
