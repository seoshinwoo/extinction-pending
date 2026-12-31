import type { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import type { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import type { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import type { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import type { Scene } from "@babylonjs/core/scene";
import type { MeleeAttack } from "./Combat";
import type { Player, PlayerTraversal } from "./Player";
import type { TerrainSurface } from "./Terrain";

export interface MapContext {
  scene: Scene;
  camera: ArcRotateCamera;
  ambient: HemisphericLight;
  sunlight: DirectionalLight;
  shadows: ShadowGenerator;
}

export interface MapWorld {
  terrain: TerrainSurface;
  spawn?: PlayerTraversal["start"];
  traversal?: PlayerTraversal;
  minimap?: HTMLElement;
  maxDeltaSeconds?: number;
  beforePlayerUpdate?(dt: number, player: Player): void;
  update?(dt: number, player: Player, attack: MeleeAttack | undefined, complete: () => void): void;
  animate?(dt: number): void;
}

export interface MapAmbience {
  url: string;
  volume: number;
}

export interface MapDefinition {
  title: string;
  artwork: string;
  portraitArtwork?: string;
  order?: number;
  theme?: {
    accent: string;
    title: string;
    buttonText: string;
    buttonBorder: string;
    buttonBackground: string;
    buttonHover: string;
  };
  backgroundShade?: string;
  sunlightDirection?: [number, number, number];
  ambience?: MapAmbience;
  create(context: MapContext): MapWorld | Promise<MapWorld>;
}
