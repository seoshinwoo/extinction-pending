import type { MapAmbience } from "./MapDefinition";

export type GameSound =
  | "alienDash"
  | "alienDie"
  | "alienEncounter"
  | "meteorImpact"
  | "dinoAttack"
  | "dinoDie"
  | "dinoWalk"
  | "mammothAttack"
  | "mammothDie"
  | "mammothRoar"
  | "mammothWalk";

interface PositionLike {
  readonly x: number;
  readonly z: number;
}

interface SoundDefinition {
  readonly url: string;
  readonly volume: number;
  readonly maximumDistance: number;
}

interface PlayingOneShot {
  readonly volume: number;
  readonly release: () => void;
}

const SOUND_BASE_URL = `${import.meta.env.BASE_URL}sounds/`;

const SOUNDS: Record<GameSound, SoundDefinition> = {
  alienDash: { url: `${SOUND_BASE_URL}alien_dash.wav`, volume: 0.72, maximumDistance: 1_250 },
  alienDie: { url: `${SOUND_BASE_URL}alien_die.wav`, volume: 0.82, maximumDistance: 1_500 },
  alienEncounter: { url: `${SOUND_BASE_URL}alien_encounter.wav`, volume: 0.68, maximumDistance: 1_800 },
  meteorImpact: { url: `${SOUND_BASE_URL}commet.wav`, volume: 0.58, maximumDistance: 1_650 },
  dinoAttack: { url: `${SOUND_BASE_URL}dino_attack.wav`, volume: 0.78, maximumDistance: 900 },
  dinoDie: { url: `${SOUND_BASE_URL}dino_die.wav`, volume: 0.9, maximumDistance: 1_200 },
  dinoWalk: { url: `${SOUND_BASE_URL}dino_walk.wav`, volume: 0.42, maximumDistance: 850 },
  mammothAttack: { url: `${SOUND_BASE_URL}mammoth_attack.wav`, volume: 0.72, maximumDistance: 1_100 },
  mammothDie: { url: `${SOUND_BASE_URL}mammoth_die.wav`, volume: 0.82, maximumDistance: 1_350 },
  mammothRoar: { url: `${SOUND_BASE_URL}mammoth_roar.wav`, volume: 0.68, maximumDistance: 1_500 },
  mammothWalk: { url: `${SOUND_BASE_URL}mammoth_walk.wav`, volume: 0.34, maximumDistance: 850 },
};

const MINIMUM_AUDIBLE_VOLUME = 0.008;
const MAX_METEOR_IMPACT_VOICES = 3;
const BACKGROUND_MUSIC_VOLUME = 0.26;

export class SpatialSoundLoop {
  readonly element: HTMLAudioElement;
  readonly baseVolume: number;
  readonly maximumDistance: number;
  private readonly audioSystem: GameAudio;
  private active = false;
  private disposed = false;
  private readonly position = { x: 0, z: 0 };

  constructor(
    audioSystem: GameAudio,
    element: HTMLAudioElement,
    baseVolume: number,
    maximumDistance: number,
  ) {
    this.audioSystem = audioSystem;
    this.element = element;
    this.baseVolume = baseVolume;
    this.maximumDistance = maximumDistance;
  }

  setActive(active: boolean): void {
    if (this.disposed || this.active === active) {
      return;
    }
    this.active = active;
    this.audioSystem.refreshLoop(this);
  }

  setPosition(position: PositionLike): void {
    this.position.x = position.x;
    this.position.z = position.z;
    this.audioSystem.refreshLoop(this);
  }

  setPlaybackRate(rate: number): void {
    this.element.playbackRate = Math.max(0.5, Math.min(2, rate));
  }

  get emitterPosition(): PositionLike {
    return this.position;
  }

  get isActive(): boolean {
    return this.active;
  }

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    this.active = false;
    this.element.pause();
    this.audioSystem.removeLoop(this);
  }
}

class GameAudio {
  private readonly listenerPosition = { x: 0, z: 0 };
  private readonly loops = new Set<SpatialSoundLoop>();
  private readonly playingOneShots = new Map<HTMLAudioElement, PlayingOneShot>();
  private readonly meteorImpactVoices: HTMLAudioElement[] = [];
  private readonly backgroundMusic = createLoopingAudio(
    `${SOUND_BASE_URL}extinction_pending_bg.mp3`,
    BACKGROUND_MUSIC_VOLUME,
    "none",
  );
  private ambience?: { element: HTMLAudioElement; volume: number };
  private masterVolume = 1;
  private sessionActive = false;
  private unlocked = false;
  private paused = false;

  constructor() {
    const unlock = (): void => {
      this.unlocked = true;
      this.playRequestedAudio();
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
  }

  startAmbient(ambience?: MapAmbience): void {
    // Called directly by the Game Start button, including keyboard activation.
    this.unlocked = true;
    this.sessionActive = true;
    this.ambience?.element.pause();
    this.ambience = ambience && {
      element: createLoopingAudio(ambience.url, ambience.volume * this.masterVolume, "none"),
      volume: ambience.volume,
    };
    this.playRequestedAudio();
  }

  stopSession(): void {
    this.sessionActive = false;
    this.backgroundMusic.pause();
    this.ambience?.element.pause();
    this.backgroundMusic.currentTime = 0;
    this.ambience = undefined;
    for (const [element, voice] of this.playingOneShots) {
      element.pause();
      voice.release();
    }
    for (const loop of this.loops) {
      loop.dispose();
    }
    this.paused = false;
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) {
      return;
    }

    this.paused = paused;
    if (paused) {
      this.backgroundMusic.pause();
      this.ambience?.element.pause();
      for (const element of this.playingOneShots.keys()) {
        element.pause();
      }
      for (const loop of this.loops) {
        this.refreshLoop(loop);
      }
    } else {
      this.playRequestedAudio();
      for (const [element, voice] of this.playingOneShots) {
        void element.play().catch(voice.release);
      }
    }
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = Math.min(1, Math.max(0, volume));
    const muted = this.masterVolume === 0;
    this.backgroundMusic.volume = BACKGROUND_MUSIC_VOLUME * this.masterVolume;
    this.backgroundMusic.muted = muted;
    if (this.ambience) {
      this.ambience.element.volume = this.ambience.volume * this.masterVolume;
      this.ambience.element.muted = muted;
    }
    for (const [element, voice] of this.playingOneShots) {
      element.volume = voice.volume * this.masterVolume;
      element.muted = muted;
    }
    for (const loop of this.loops) {
      this.refreshLoop(loop);
    }
  }

  updateListener(position: PositionLike): void {
    this.listenerPosition.x = position.x;
    this.listenerPosition.z = position.z;
    for (const loop of this.loops) {
      this.refreshLoop(loop);
    }
  }

  play(sound: GameSound, position?: PositionLike): void {
    if (this.paused || !this.unlocked || this.masterVolume === 0) {
      return;
    }

    const definition = SOUNDS[sound];
    const volume = position
      ? this.getSpatialVolume(
          position,
          definition.volume,
          definition.maximumDistance,
        )
      : definition.volume;
    if (volume < MINIMUM_AUDIBLE_VOLUME) {
      return;
    }

    const element = sound === "meteorImpact"
      ? this.getMeteorImpactVoice()
      : new Audio(definition.url);
    if (!element) {
      return;
    }
    element.preload = "auto";
    element.volume = volume * this.masterVolume;
    element.muted = false;
    let released = false;
    const release = (): void => {
      // A media error can fire an event and reject play() for the same voice.
      if (released) {
        return;
      }
      released = true;
      element.removeEventListener("ended", release);
      element.removeEventListener("error", release);
      this.playingOneShots.delete(element);
    };
    this.playingOneShots.set(element, { volume, release });
    element.addEventListener("ended", release, { once: true });
    element.addEventListener("error", release, { once: true });
    void element.play().catch(release);
  }

  private getMeteorImpactVoice(): HTMLAudioElement | undefined {
    const idleVoice = this.meteorImpactVoices.find(
      (voice) => !this.playingOneShots.has(voice),
    );
    if (idleVoice) {
      if (idleVoice.error) {
        idleVoice.load();
      }
      idleVoice.currentTime = 0;
      return idleVoice;
    }

    if (this.meteorImpactVoices.length >= MAX_METEOR_IMPACT_VOICES) {
      return undefined;
    }

    const voice = new Audio(SOUNDS.meteorImpact.url);
    this.meteorImpactVoices.push(voice);
    return voice;
  }

  createSpatialLoop(sound: GameSound): SpatialSoundLoop {
    const definition = SOUNDS[sound];
    const loop = new SpatialSoundLoop(
      this,
      createLoopingAudio(definition.url, 0),
      definition.volume,
      definition.maximumDistance,
    );
    this.loops.add(loop);
    return loop;
  }

  refreshLoop(loop: SpatialSoundLoop): void {
    if (this.paused || !loop.isActive || !this.unlocked || this.masterVolume === 0) {
      loop.element.pause();
      return;
    }

    const volume = this.getSpatialVolume(
      loop.emitterPosition,
      loop.baseVolume,
      loop.maximumDistance,
    );
    loop.element.volume = volume * this.masterVolume;
    if (volume < MINIMUM_AUDIBLE_VOLUME) {
      loop.element.pause();
      return;
    }
    if (loop.element.paused) {
      void loop.element.play().catch(() => undefined);
    }
  }

  removeLoop(loop: SpatialSoundLoop): void {
    this.loops.delete(loop);
  }

  private playRequestedAudio(): void {
    if (this.paused || !this.unlocked) {
      return;
    }
    if (this.sessionActive) {
      void this.backgroundMusic.play().catch(() => undefined);
      void this.ambience?.element.play().catch(() => undefined);
    }
    for (const loop of this.loops) {
      this.refreshLoop(loop);
    }
  }

  private getSpatialVolume(
    position: PositionLike,
    baseVolume: number,
    maximumDistance: number,
  ): number {
    const distance = Math.hypot(
      position.x - this.listenerPosition.x,
      position.z - this.listenerPosition.z,
    );
    const ratio = Math.max(0, 1 - distance / maximumDistance);
    return Math.min(1, baseVolume * ratio * ratio);
  }
}

function createLoopingAudio(
  url: string,
  volume: number,
  preload: "auto" | "none" = "auto",
): HTMLAudioElement {
  const element = new Audio(url);
  element.loop = true;
  element.preload = preload;
  element.volume = volume;
  return element;
}

export const gameAudio = new GameAudio();
