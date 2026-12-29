import "./style.css";
import type { Game } from "./game/Game";
import { gameAudio } from "./game/GameAudio";

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);

  if (!element) {
    throw new Error(`필수 HTML 요소를 찾을 수 없습니다: ${selector}`);
  }

  return element;
}

const frontScreen = requireElement<HTMLElement>(".front-screen");
const frontMenu = requireElement<HTMLElement>(".front-menu");
const optionPanel = requireElement<HTMLElement>(".option-panel");
const startButton = requireElement<HTMLButtonElement>("#game-start");
const optionButton = requireElement<HTMLButtonElement>("#open-options");
const backButton = requireElement<HTMLButtonElement>("#close-options");
const startStatus = requireElement<HTMLElement>("#start-status");
const volumeInput = requireElement<HTMLInputElement>("#game-volume");
const volumeValue = requireElement<HTMLOutputElement>("#volume-value");
const gameView = requireElement<HTMLElement>("#game-view");
const canvas = requireElement<HTMLCanvasElement>("#game-canvas");
const volumeKey = "extinction-pending.game-volume";

function readVolume(): number {
  try {
    const storedValue = localStorage.getItem(volumeKey);
    const volume = storedValue === null ? 100 : Number(storedValue);
    return Number.isFinite(volume) ? Math.min(100, Math.max(0, volume)) : 100;
  } catch {
    return 100;
  }
}

function applyVolume(): void {
  const percent = volumeInput.valueAsNumber;
  volumeValue.value = `${percent}%`;
  volumeInput.setAttribute("aria-valuetext", volumeValue.value);
  gameAudio.setMasterVolume(percent / 100);
}

function showOptions(open: boolean): void {
  frontMenu.hidden = open;
  optionPanel.hidden = !open;
  (open ? volumeInput : optionButton).focus();
}

volumeInput.valueAsNumber = readVolume();
applyVolume();
volumeInput.addEventListener("input", () => {
  applyVolume();
  try {
    localStorage.setItem(volumeKey, volumeInput.value);
  } catch {
    // The current session still uses the selected volume if storage is unavailable.
  }
});

optionButton.addEventListener("click", () => showOptions(true));
backButton.addEventListener("click", () => showOptions(false));
optionPanel.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    showOptions(false);
  }
});

startButton.addEventListener("click", async () => {
  startButton.disabled = true;
  optionButton.disabled = true;
  startStatus.textContent = "Loading game…";
  let game: Game | undefined;

  try {
    gameAudio.startAmbient();
    const { Game } = await import("./game/Game");
    gameView.hidden = false;
    game = new Game(canvas);
    await game.start();
    frontScreen.hidden = true;
    gameView.inert = false;
    canvas.focus({ preventScroll: true });
  } catch (error) {
    console.error("Could not start the game.", error);
    game?.dispose();
    gameAudio.stopAmbient();
    gameView.hidden = true;
    startStatus.textContent = "Could not start the game. Try again.";
    startButton.disabled = false;
    optionButton.disabled = false;
    startButton.focus();
  }
});
