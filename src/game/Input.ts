export class Input {
  private readonly pressedKeys = new Set<string>();

  constructor() {
    window.addEventListener("keydown", this.handleKeyDown);
    window.addEventListener("keyup", this.handleKeyUp);
    window.addEventListener("blur", this.handleWindowBlur);
  }

  getForwardAxis(): number {
    return (
      (this.pressedKeys.has("KeyW") ? 1 : 0) -
      (this.pressedKeys.has("KeyS") ? 1 : 0)
    );
  }

  getTurnAxis(): number {
    return (
      (this.pressedKeys.has("KeyD") ? 1 : 0) -
      (this.pressedKeys.has("KeyA") ? 1 : 0)
    );
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    this.pressedKeys.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private handleWindowBlur = (): void => {
    this.pressedKeys.clear();
  };
}
