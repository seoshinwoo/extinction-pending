import "./style.css";
import { Game } from "./game/Game";

function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);

  if (!element) {
    throw new Error(`필수 HTML 요소를 찾을 수 없습니다: ${selector}`);
  }

  return element;
}

const canvas = requireElement<HTMLCanvasElement>("#game-canvas");
const game = new Game(canvas);

await game.start();
