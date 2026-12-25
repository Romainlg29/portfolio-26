import type { Camera } from "three";
import type { LiveSoundscape } from "./LiveSoundscape";
import type { MovingPart } from "./movingParts";
import { useDeck } from "@/deck/useDeck";
import { canSound, useSound } from "./useSound";

/** What a browser takes for a visitor's wish to hear something. */
const GESTURES = ["pointerdown", "pointerup", "keydown"] as const;
/** The first sound comes up from nothing this slowly, and later ones quicker */
const FIRST_FADE_SECONDS = 1.6;
const FADE_SECONDS = 0.5;
const SILENCE_SECONDS = 0.12;

/**
 * Has the hangar heard while the visitor wants it and looks at it. The sound's
 * code is fetched at their first press, and muted, nothing of it runs.
 */
class SoundPlayer {
  protected _context: AudioContext | null = null;
  protected _live: LiveSoundscape | null = null;
  protected _camera: Camera | null = null;
  protected _pausing = 0;

  /**
   * Waits for a press, and follows the page from then on.
   * @returns How to end it, as when the text is shown
   */
  start(): () => void {
    if (!canSound()) return () => {};

    const listeners = new AbortController();
    const { signal } = listeners;
    const stopWatching = useSound.subscribe(this._sync);
    const stopWatchingDeck = useDeck.subscribe((state, before) => {
      if (state.view !== before.view) this._sync();
    });

    for (const gesture of GESTURES) {
      addEventListener(gesture, this._onGesture, {
        signal,
        capture: true,
        passive: true,
      });
    }
    document.addEventListener("visibilitychange", this._sync, { signal });

    return () => {
      listeners.abort();
      stopWatching();
      stopWatchingDeck();
      this._end();
    };
  }

  /** Hears from a camera, from now on. */
  hearFrom(camera: Camera): void {
    this._camera = camera;
    this._live?.hearFrom(camera);
  }

  /** Whether anything is heard at all. */
  get isPlaying(): boolean {
    return this._live !== null && this._context?.state === "running";
  }

  /** Follows the hangar by a frame. */
  update(): void {
    if (this.isPlaying) this._live!.update();
  }

  /** Has a part of the jet heard that moves in this frame. */
  readonly move = (
    part: MovingPart,
    speedShare: number,
    isAtEnd: boolean,
  ): void => {
    if (this.isPlaying) this._live!.move(part, speedShare, isAtEnd);
  };

  protected get _isWanted(): boolean {
    // A fight that covers the hangar is all there is to hear
    const isCovered = useDeck.getState().view === "flight";

    return useSound.getState().isOn && !document.hidden && !isCovered;
  }

  /**
   * A context only sounds when a press has made it or woken it, in the press
   * itself: Safari forgets the press by the time some code is fetched. A call
   * or another app can also have cut it since.
   */
  protected readonly _onGesture = (): void => {
    if (!this._isWanted || this._context?.state === "running") return;

    this._wake();
  };

  protected readonly _sync = (): void => {
    window.clearTimeout(this._pausing);

    if (this._isWanted) {
      const isPress = navigator.userActivation?.isActive ?? true;

      if (this._context || isPress) this._wake();

      return;
    }
    if (!this._context) return;

    this._live?.fade(false, SILENCE_SECONDS);
    this._pausing = window.setTimeout(() => {
      void this._context?.suspend();
    }, SILENCE_SECONDS * 1500);
  };

  protected _wake(): void {
    if (!this._context) {
      this._context = new AudioContext({ latencyHint: "interactive" });
      this._context.addEventListener("statechange", this._onState);
      void this._load(this._context);
    }

    // Never settles while the browser says no: the next press asks again
    void this._context.resume().catch(() => null);
    if (this._context.state === "running") this._comeUp(FADE_SECONDS);
  }

  protected readonly _onState = (): void => {
    if (this._context?.state === "running" && this._isWanted) {
      this._comeUp(FADE_SECONDS);
    }
  };

  /** Catches up with a hangar that has moved on in silence, and is heard. */
  protected _comeUp(seconds: number): void {
    this._live?.update();
    this._live?.fade(true, seconds);
  }

  protected async _load(context: AudioContext): Promise<void> {
    try {
      const { createLiveSoundscape } = await import("./LiveSoundscape");
      const live = await createLiveSoundscape(context);

      // The text may have been shown meanwhile
      if (this._context !== context) {
        live.dispose();

        return;
      }

      this._live = live;
      if (this._camera) live.hearFrom(this._camera);
      if (this._isWanted) this._comeUp(FIRST_FADE_SECONDS);
    } catch (error) {
      console.warn("The hangar stays silent.", error);
    }
  }

  protected _end(): void {
    const context = this._context;

    window.clearTimeout(this._pausing);
    this._live?.dispose();
    this._live = null;
    this._context = null;
    context?.removeEventListener("statechange", this._onState);
    void context?.close();
  }
}

/** The one there is: a page has one pair of ears. */
export const player = new SoundPlayer();
