import { Vector3 } from "@babylonjs/core/Maths/math.vector";

const gameKeys = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD", "ShiftLeft", "ShiftRight", "Space",
]);

export class Input {
  private readonly listeners = new AbortController();
  private readonly controls = document.querySelector<HTMLElement>(".touch-controls")!;
  private readonly joystick = document.querySelector<HTMLElement>(".joystick")!;
  private readonly thumb = document.querySelector<HTMLElement>(".joystick__thumb")!;
  private readonly sprint = document.querySelector<HTMLElement>(".touch-actions .sprint")!;
  private readonly attack = document.querySelector<HTMLElement>(".touch-actions .attack")!;
  private readonly pointers = new Map<HTMLElement, number>();
  private stickRight = 0;
  private stickForward = 0;
  private readonly pressedKeys = new Set<string>();
  private attackQueued = false;
  private enabled = true;

  constructor(canvas: HTMLCanvasElement) {
    const options = { signal: this.listeners.signal };
    window.addEventListener("keydown", this.handleKeyDown, options);
    window.addEventListener("keyup", this.handleKeyUp, options);
    window.addEventListener("blur", this.clear, options);
    document.addEventListener("visibilitychange", this.clear, options);
    canvas.closest<HTMLElement>("#game-view")!.addEventListener("pointerdown", (event) => {
      if (this.enabled && event.pointerType === "touch") {
        this.controls.dataset.inputMode = "touch";
      }
    }, { ...options, capture: true });
    canvas.addEventListener("pointerdown", (event) => {
      if (this.enabled && event.pointerType === "mouse") {
        this.hideTouchControls();
      }
    }, options);
    canvas.addEventListener("wheel", () => {
      if (this.enabled) this.hideTouchControls();
    }, { ...options, passive: true });
    for (const control of [this.joystick, this.sprint, this.attack]) {
      control.addEventListener("pointerdown", (event) => {
        if (event.pointerType !== "touch") return;
        event.preventDefault();
        if (!this.enabled || this.pointers.has(control)) return;
        control.setPointerCapture(event.pointerId);
        this.pointers.set(control, event.pointerId);
        control.classList.add("pressed");
        if (control === this.attack) this.attackQueued = true;
        if (control === this.joystick) this.moveStick(event);
      }, options);
      const release = (event: PointerEvent) => {
        if (this.pointers.get(control) === event.pointerId) {
          this.releaseControl(control);
        }
      };
      control.addEventListener("pointerup", release, options);
      control.addEventListener("pointercancel", release, options);
      control.addEventListener("lostpointercapture", release, options);
    }
    this.joystick.addEventListener("pointermove", this.moveStick, options);
  }

  dispose(): void {
    this.listeners.abort();
    this.clear();
    delete this.controls.dataset.inputMode;
  }

  private moveStick = (event: PointerEvent): void => {
    if (this.pointers.get(this.joystick) !== event.pointerId) return;
    const bounds = this.joystick.getBoundingClientRect();
    const x = event.clientX - bounds.left - bounds.width / 2;
    const y = event.clientY - bounds.top - bounds.height / 2;
    const distance = Math.hypot(x, y);
    const radius = (bounds.width - this.thumb.offsetWidth) / 2;
    const scale = radius / Math.max(radius, distance);
    this.thumb.style.transform = `translate(${x * scale}px, ${y * scale}px)`;
    const active = distance > bounds.width * 0.07;
    this.stickRight = active ? x / distance : 0;
    this.stickForward = active ? -y / distance : 0;
  };

  private releaseControl(control: HTMLElement): void {
    const pointerId = this.pointers.get(control)!;
    this.pointers.delete(control);
    if (control.hasPointerCapture(pointerId)) control.releasePointerCapture(pointerId);
    control.classList.remove("pressed");
    if (control === this.joystick) {
      this.thumb.style.transform = "";
      this.stickRight = 0;
      this.stickForward = 0;
    }
  }

  getMovementDirection(cameraAlpha: number): Vector3 {
    if (!this.enabled) {
      return Vector3.Zero();
    }
    const forwardAxis =
      this.stickForward +
      (this.pressedKeys.has("KeyW") ? 1 : 0) -
      (this.pressedKeys.has("KeyS") ? 1 : 0);
    const rightAxis =
      this.stickRight +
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
      this.pointers.has(this.sprint) ||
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
    if (!this.enabled || !gameKeys.has(event.code)) {
      return;
    }
    if (!event.repeat) this.hideTouchControls();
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

  private clear = (): void => {
    for (const control of this.pointers.keys()) this.releaseControl(control);
    this.pressedKeys.clear();
    this.attackQueued = false;
  };

  private hideTouchControls(): void {
    for (const control of this.pointers.keys()) this.releaseControl(control);
    this.controls.dataset.inputMode = "desktop";
  }
}
