import { Vector3 } from "@babylonjs/core/Maths/math.vector";

export class Input {
  private readonly pressedKeys = new Set<string>();
  private attackQueued = false;
  private enabled = true;

  constructor() {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
  }

  dispose(): void {
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
    window.removeEventListener("blur", this.handleWindowBlur);
  }

  getMovementDirection(cameraAlpha: number): Vector3 {
    if (!this.enabled) {
      return Vector3.Zero();
    }
    const forwardAxis =
      (this.pressedKeys.has("KeyW") ? 1 : 0) -
      (this.pressedKeys.has("KeyS") ? 1 : 0);
    const rightAxis =
      (this.pressedKeys.has("KeyD") ? 1 : 0) -
      (this.pressedKeys.has("KeyA") ? 1 : 0);

    // ArcRotateCamera.alpha describes the horizontal offset from its target.
    const cos = Math.cos(cameraAlpha);
    const sin = Math.sin(cameraAlpha);
    return new Vector3(
      -cos * forwardAxis - sin * rightAxis,
      0,
      -sin * forwardAxis + cos * rightAxis,
    ).normalize();
  }

  isSprinting(): boolean {
    if (!this.enabled) {
      return false;
    }
    return (
      this.pressedKeys.has("ShiftLeft") || this.pressedKeys.has("ShiftRight")
    );
  }

  consumeAttackPressed(): boolean {
    if (!this.enabled) {
      this.attackQueued = false;
      return false;
    }
    const attackPressed = this.attackQueued;
    this.attackQueued = false;
    return attackPressed;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) {
      return;
    }
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) {
        this.attackQueued = true;
      }
    }
    this.pressedKeys.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private handleWindowBlur = (): void => {
    this.clear();
  };

  private clear(): void {
    this.pressedKeys.clear();
    this.attackQueued = false;
  }
}
