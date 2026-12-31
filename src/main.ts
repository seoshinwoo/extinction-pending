import "./style.css";
import { createCustomMenu } from "./CustomMenu";
import type { Game } from "./game/Game";
import { maps } from "./game/MapCatalog";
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
const mapPicker = requireElement<HTMLFieldSetElement>(".map-picker");
const optionButton = requireElement<HTMLButtonElement>("#open-options");
const homeButton = requireElement<HTMLButtonElement>("#close-options");
const startStatus = requireElement<HTMLElement>("#start-status");
const volumeInput = requireElement<HTMLInputElement>("#game-volume");
const volumeValue = requireElement<HTMLOutputElement>("#volume-value");
const fullscreenToggle = requireElement<HTMLButtonElement>("#game-fullscreen");
const gameView = requireElement<HTMLElement>("#game-view");
const canvas = requireElement<HTMLCanvasElement>("#game-canvas");
const gameMenuLayer = requireElement<HTMLElement>("#game-menu-layer");
const gameMenuButton = requireElement<HTMLButtonElement>("#game-menu");
const pauseOverlay = requireElement<HTMLElement>("#pause-overlay");
const pausePanel = requireElement<HTMLElement>("#pause-panel");
const pauseHomeButton = requireElement<HTMLButtonElement>("#pause-home");
const pauseOptionsButton = requireElement<HTMLButtonElement>("#pause-options");
const pauseRestartButton = requireElement<HTMLButtonElement>("#pause-restart");
const volumeKey = "extinction-pending.game-volume";
const fullscreenKey = "extinction-pending.fullscreen";
const customMenu = createCustomMenu();

let selectedMap = maps[0];
for (const map of maps) {
  const card = document.createElement("label");
  card.className = "map-card";
  card.style.setProperty("--landscape", cssImage(map.artwork));
  if (map.theme) card.style.setProperty("--accent", map.theme.accent);

  const radio = document.createElement("input");
  radio.type = "radio";
  radio.name = "map";
  radio.value = map.id;
  radio.defaultChecked = map === selectedMap;

  const title = document.createElement("span");
  title.textContent = map.title;
  card.append(radio, title);
  mapPicker.append(card);
}
mapPicker.addEventListener("change", updateMapSelection);
window.addEventListener("pageshow", updateMapSelection);
updateMapSelection();

function cssImage(url: string): string {
  return `url(${JSON.stringify(url)})`;
}

function updateMapSelection(): void {
  const id = mapPicker.querySelector<HTMLInputElement>("input:checked")?.value;
  selectedMap = maps.find(map => map.id === id) ?? maps[0];
  const { artwork, portraitArtwork, theme, backgroundShade } = selectedMap;
  frontScreen.style.setProperty("--map-artwork", cssImage(artwork));
  frontScreen.style.setProperty("--map-portrait", cssImage(portraitArtwork ?? artwork));
  frontScreen.classList.toggle("front-screen--portrait-art", Boolean(portraitArtwork));

  const properties = {
    "--map-background-shade": backgroundShade,
    "--map-title": theme?.title,
    "--map-button-text": theme?.buttonText,
    "--map-button-border": theme?.buttonBorder,
    "--map-button-background": theme?.buttonBackground,
    "--map-button-hover": theme?.buttonHover,
  };
  for (const [name, value] of Object.entries(properties)) {
    if (value) frontScreen.style.setProperty(name, value);
    else frontScreen.style.removeProperty(name);
  }
}

let game: Game | undefined;
let loading = false;
let pauseOpen = false;
let pauseOptionsOpen = false;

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

function readFullscreen(): boolean {
  try {
    return localStorage.getItem(fullscreenKey) === "true";
  } catch {
    return false;
  }
}

let fullscreen = readFullscreen();

function applyFullscreenPreference(): void {
  document.documentElement.dataset.fullscreen = String(fullscreen);
  fullscreenToggle.setAttribute("aria-checked", String(fullscreen));
  fullscreenToggle.textContent = fullscreen ? "ON" : "OFF";
}

async function applyNativeFullscreen(): Promise<void> {
  const root = document.documentElement;
  try {
    if (fullscreen && document.fullscreenEnabled && !document.fullscreenElement) {
      await root.requestFullscreen({ navigationUI: "hide" });
    }

    if (!fullscreen && document.fullscreenElement === root) {
      await document.exitFullscreen();
    }
  } catch (error) {
    console.warn("Could not change native fullscreen mode.", error);
  }
}

function showOptions(open: boolean): void {
  frontMenu.hidden = open;
  optionPanel.hidden = !open;
  (open ? volumeInput : optionButton).focus();
}

function showPauseOptions(open: boolean): void {
  pauseOptionsOpen = open;
  pausePanel.hidden = open;
  optionPanel.hidden = !open;
  if (open) {
    pauseOverlay.append(optionPanel);
    optionPanel.dataset.context = "pause";
    homeButton.setAttribute("aria-label", "Return to pause menu");
    homeButton.title = "Back";
    gameMenuLayer.setAttribute("aria-label", "Game options");
    volumeInput.focus({ preventScroll: true });
  } else {
    frontScreen.append(optionPanel);
    delete optionPanel.dataset.context;
    homeButton.setAttribute("aria-label", "Return to main menu");
    homeButton.title = "Home";
    gameMenuLayer.setAttribute("aria-label", "Pause menu");
    if (pauseOpen) {
      pauseOptionsButton.focus({ preventScroll: true });
    }
  }
}

function updatePauseUI(open: boolean): void {
  pauseOpen = open;
  if (!open && pauseOptionsOpen) {
    showPauseOptions(false);
  }
  pauseOverlay.hidden = !open;
  canvas.inert = open;
  gameMenuButton.setAttribute("aria-expanded", String(open));
  gameMenuButton.setAttribute("aria-label", open ? "Resume game" : "Pause game");
  gameMenuButton.title = open ? "Resume game" : "Pause game";
  if (open) {
    gameMenuLayer.setAttribute("role", "dialog");
    gameMenuLayer.setAttribute("aria-modal", "true");
    gameMenuLayer.setAttribute("aria-label", "Pause menu");
  } else {
    gameMenuLayer.removeAttribute("role");
    gameMenuLayer.removeAttribute("aria-modal");
    gameMenuLayer.removeAttribute("aria-label");
  }
}

function setPauseMenu(open: boolean): void {
  if (!game || loading || pauseOpen === open) {
    return;
  }

  game.setPaused(open);
  updatePauseUI(open);
  (open ? gameMenuButton : canvas).focus({ preventScroll: true });
}

function endGame(): void {
  updatePauseUI(false);
  gameView.inert = true;
  gameView.hidden = true;
  game?.dispose();
  game = undefined;
  gameAudio.stopSession();
  delete document.body.dataset.gameState;
  frontScreen.hidden = false;
  frontMenu.hidden = false;
  optionPanel.hidden = true;
  startStatus.textContent = "";
  startButton.disabled = false;
  mapPicker.disabled = false;
  customMenu.openButton.disabled = false;
  optionButton.disabled = false;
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

applyFullscreenPreference();
fullscreenToggle.addEventListener("click", () => {
  fullscreen = !fullscreen;
  applyFullscreenPreference();
  void applyNativeFullscreen();
  try {
    localStorage.setItem(fullscreenKey, String(fullscreen));
  } catch {
    // The current session still uses the selected screen mode.
  }
});

optionButton.addEventListener("click", () => showOptions(true));
homeButton.addEventListener("click", () => {
  if (pauseOptionsOpen) {
    showPauseOptions(false);
  } else {
    showOptions(false);
  }
});

gameMenuButton.addEventListener("click", () => setPauseMenu(!pauseOpen));
gameMenuButton.addEventListener("keydown", (event) => {
  if (event.code === "Space") {
    // Let the focused menu button activate without also queuing a game attack.
    event.stopPropagation();
  }
});
pauseOptionsButton.addEventListener("click", () => showPauseOptions(true));
pauseHomeButton.addEventListener("click", () => {
  endGame();
  startButton.focus({ preventScroll: true });
});
pauseRestartButton.addEventListener("click", () => {
  endGame();
  void startGame();
});
pauseOverlay.addEventListener("click", (event) => {
  if (event.target !== pauseOverlay) {
    return;
  }
  if (pauseOptionsOpen) {
    showPauseOptions(false);
  } else {
    setPauseMenu(false);
  }
});

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !event.repeat && !loading) {
    if (game) {
      event.preventDefault();
      if (pauseOptionsOpen) {
        showPauseOptions(false);
      } else {
        setPauseMenu(!pauseOpen);
      }
    } else if (!optionPanel.hidden) {
      event.preventDefault();
      showOptions(false);
    }
  }

  // Keep keyboard navigation inside the pause dialog, including its resume button.
  if (event.key === "Tab" && pauseOpen) {
    const controls = pauseOptionsOpen
      ? [gameMenuButton, homeButton, volumeInput, fullscreenToggle]
      : [gameMenuButton, pauseHomeButton, pauseOptionsButton, pauseRestartButton];
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

async function startGame(): Promise<void> {
  if (loading || game) {
    return;
  }
  loading = true;
  const map = selectedMap;
  mapPicker.disabled = true;
  startButton.disabled = true;
  customMenu.openButton.disabled = true;
  optionButton.disabled = true;
  startStatus.textContent = "Loading game…";

  try {
    gameAudio.startAmbient(map.ambience);
    void applyNativeFullscreen();
    const { Game } = await import("./game/Game");
    gameView.hidden = false;
    game = new Game(canvas);
    await game.start(map, await customMenu.selection());
    frontScreen.hidden = true;
    gameView.inert = false;
    canvas.focus({ preventScroll: true });
  } catch (error) {
    console.error("Could not start the game.", error);
    endGame();
    startStatus.textContent = "Could not start the game. Try again.";
    startButton.focus();
  } finally {
    loading = false;
  }
}

startButton.addEventListener("click", () => void startGame());

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`).catch((error) => {
    console.warn("Could not register the web app service worker.", error);
  });
}
