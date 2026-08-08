import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { Input } from "./Input";
import { MeteorSystem } from "./MeteorSystem";
import { Player } from "./Player";
import { createWorld } from "./World";

export class Game {
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly input: Input;
  private player?: Player;
  private meteorSystem?: MeteorSystem;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.input = new Input();
  }

  async start(): Promise<void> {
    const shadows = createWorld(this.scene);
    this.player = await Player.create(this.scene);
    this.meteorSystem = await MeteorSystem.create(this.scene, shadows);

    this.engine.runRenderLoop(() => {
      const deltaSeconds = this.engine.getDeltaTime() / 1000;
      this.player?.update(
        this.input.getForwardAxis(),
        this.input.getTurnAxis(),
        deltaSeconds,
      );
      if (this.player) {
        this.meteorSystem?.update(deltaSeconds, this.player.mesh.position);
      }
      this.scene.render();
    });

    window.addEventListener("resize", () => {
      this.engine.resize();
    });
  }

  getPlayer(): Player {
    if (!this.player) {
      throw new Error("게임이 아직 시작되지 않았습니다.");
    }

    return this.player;
  }
}
