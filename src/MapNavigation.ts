export function setupMapNavigation(picker: HTMLFieldSetElement, onSelect: (index: number) => void) {
  const previous = picker.querySelector<HTMLButtonElement>("#previous-map")!;
  const next = picker.querySelector<HTMLButtonElement>("#next-map")!;
  const viewport = picker.querySelector<HTMLElement>(".map-viewport")!;
  const radios = Array.from(picker.querySelectorAll<HTMLInputElement>('input[name="map"]'));
  const visible = Math.min(3, radios.length);
  const last = radios.length - 1;
  picker.style.setProperty("--visible-maps", String(visible));
  picker.style.setProperty("--map-count", String(radios.length));
  let index = 0;

  function syncSelection() {
    index = Math.max(0, radios.findIndex(radio => radio.checked));
    // Center the selection except where the first or last cards must stay in view.
    const first = Math.max(0, Math.min(index - 1, radios.length - visible));
    picker.style.setProperty("--first-map", String(first));
    picker.style.setProperty("--map-index", String(index));
    previous.disabled = index === 0;
    next.disabled = index === last;
    onSelect(index);
  }

  function move(step: number) {
    const radio = radios[index + step];
    if (!radio || picker.disabled) return;
    if (viewport.contains(document.activeElement)) radio.focus({ preventScroll: true });
    radio.click();
  }

  previous.addEventListener("click", () => move(-1));
  next.addEventListener("click", () => move(1));
  picker.addEventListener("change", syncSelection);
  window.addEventListener("pageshow", syncSelection);
  syncSelection();

  // Accumulate small trackpad deltas and ignore the tail of a flick.
  let distance = 0;
  let lastWheel = -Infinity;
  let lastStep = -Infinity;
  picker.addEventListener("wheel", event => {
    if (event.ctrlKey || picker.disabled) return;
    event.preventDefault();
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (event.timeStamp - lastWheel > 120 || distance * delta < 0) distance = 0;
    lastWheel = event.timeStamp;
    if (lastWheel - lastStep < 160) return;
    distance += delta * (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : 40);
    if (Math.abs(distance) >= 40) {
      move(Math.sign(distance));
      lastStep = lastWheel;
      distance = 0;
    }
  }, { passive: false });

  let drag: { id: number; start: number } | undefined;
  let swiped = false;
  viewport.addEventListener("pointerdown", event => {
    if (picker.disabled || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, start: event.clientX };
    swiped = false;
    (event.target as Element).setPointerCapture(event.pointerId);
  });
  viewport.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = drag.start - event.clientX;
    drag = undefined;
    if (Math.abs(dx) < 24) return;
    swiped = true;
    move(Math.sign(dx));
  });
  viewport.addEventListener("pointercancel", () => { drag = undefined; });
  // A swipe also generates a click on the card where it began.
  viewport.addEventListener("click", event => {
    if (swiped && event.detail > 0) event.preventDefault();
  });
}
