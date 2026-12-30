import { advance, type RootStore } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { isBatteryLow, watchBattery } from "@/quality/battery";
import { record } from "@/stats/record";
import { type Saving, Savings } from "./Savings";
import { PICTURE_SHARE, setPace } from "./session";
import { windowFrames } from "./windowFrames";

/**
 * Whoever wears the headset is in the dark for no longer than this: what is not
 * made by then comes into the picture as it is.
 */
const LONGEST_DARK_MILLISECONDS = 5000;
/** Nor is anybody kept from it for longer than this. */
const LONGEST_REHEARSAL_MILLISECONDS = 25_000;

/** Waits for some work, but only so long. What fails after that is only noted. */
const within = async (
  milliseconds: number,
  work: Promise<void>,
): Promise<void> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const isLate = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, milliseconds);
  });

  try {
    await Promise.race([work, isLate]);
  } finally {
    clearTimeout(timer);
  }
  work.catch((error: unknown) => console.warn("VR lacks something.", error));
};

/**
 * The part of three 0.187 that gives the page back. It is only called for a session
 * that ends, and not for one that goes on elsewhere.
 */
type Internals = { _onSessionEnd: () => void };

/** What is drawn, and by what. */
export type Stage = Pick<
  ReturnType<RootStore["getState"]>,
  "scene" | "setFrameloop" | "invalidate"
> & { renderer: WebGPURenderer; camera: PerspectiveCamera };

/** What a headset shows: the hangar, or a fight. */
export type WornPlace = {
  /** By which its frames are counted */
  name: "hangar-vr" | "dogfight-vr";
  /** What is asked of the headset, if it has it */
  features: string[];
  /** Tells the page */
  onChange: (state: { isOpen?: boolean; hasFailed?: boolean }) => void;
  /**
   * Makes what takes long of the first picture while the page still shows, before
   * anybody can put the headset on for it
   */
  rehearse: (stage: Stage) => Promise<void>;
  /** Makes what is left of it: the headset shows nothing yet */
  prepare: (session: XRSession, stage: Stage) => Promise<void>;
  /** What it does without once frames come late, the least missed first */
  saveBy: (renderer: WebGPURenderer) => readonly Saving[];
  /** The headset has it from here on */
  begin: (session: XRSession, stage: Stage) => void;
  /**
   * Before each frame of the scene
   * @hot
   */
  track: (frame: XRFrame, time: number, stage: Stage) => void;
  /** Takes all of it away again, also if it never began */
  end: (stage: Stage) => void;
};

/**
 * Has a headset show a place, and gives the page back. In between, the headset
 * says when a frame is drawn, and not the window.
 */
export class WornSession {
  /** Also told of each frame that is drawn. @hot */
  onFrame: ((time: number) => void) | null = null;
  /** Also told once nothing more is drawn for the headset */
  onLeave: (() => void) | null = null;

  protected readonly _store: RootStore;
  protected readonly _place: WornPlace;
  protected _isOpen = false;
  protected _session: XRSession | null = null;
  protected _savings: Savings | null = null;
  protected _hasBegun = false;
  protected _frames = 0;
  protected _askedAt = 0;
  protected _beganAt = 0;

  constructor(store: RootStore, place: WornPlace) {
    this._store = store;
    this._place = place;
  }

  /** From the press until the headset is given back, or to another page. */
  get isOpen(): boolean {
    return this._isOpen;
  }

  /** To be waited for before `enter` is offered. The place opens without it too. */
  async rehearse(): Promise<void> {
    try {
      await within(
        LONGEST_REHEARSAL_MILLISECONDS,
        this._place.rehearse(this._stage()),
      );
    } catch (error) {
      console.warn("VR was not made ready.", error);
    }
  }

  /**
   * Has to be called by a press: a browser asks for one.
   * @param granted The session of the page before, which needs none
   */
  async enter(granted?: XRSession): Promise<void> {
    if (this._isOpen) return;

    this._isOpen = true;
    this._place.onChange({ isOpen: true, hasFailed: false });
    windowFrames.hold();
    try {
      const session =
        granted ??
        (await navigator.xr!.requestSession("immersive-vr", {
          optionalFeatures: this._place.features,
        }));

      this._session = session;
      session.addEventListener("end", this._leave, { once: true });
      await this._open(session);
    } catch (error) {
      console.warn("VR did not start.", error);
      this._giveUp();
    }
  }

  /**
   * Stops drawing for the headset and leaves it on, for another page to go on in it.
   * @returns Its session, or null where it shows nothing of this page yet
   */
  give(): XRSession | null {
    const { _session: session } = this;

    if (!session || !this._hasBegun) return null;

    const { xr } = this._stage().renderer as unknown as { xr: Internals };

    session.removeEventListener("end", this._leave);
    this._leave();
    xr._onSessionEnd();

    return session;
  }

  /**
   * Whether the headset asks for pictures. It is taken off if it asks for none though
   * somebody looks: they would be in the dark for good.
   */
  async isDrawing(): Promise<boolean> {
    const { _session: session } = this;
    // By the clock: a headset may slow the timers to one a second
    const until = performance.now() + LONGEST_DARK_MILLISECONDS;

    while (performance.now() < until) {
      if (this._frames > 0 || this._session !== session) break;

      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
    }
    if (this._session === null || this._session !== session) return false;
    if (this._frames > 0 || session.visibilityState === "hidden") return true;

    await session.end();

    return false;
  }

  dispose(): void {
    if (this._session) void this._session.end();
  }

  /** @hot */
  protected _stage(): Stage {
    return this._store.getState() as unknown as Stage;
  }

  protected async _open(session: XRSession): Promise<void> {
    const stage = this._stage();
    const { renderer } = stage;

    this._askedAt = performance.now();
    // The page is not drawn now, or the shaders would be made for one eye again
    stage.setFrameloop("never");
    windowFrames.hurry();
    await within(
      LONGEST_DARK_MILLISECONDS,
      this._place.prepare(session, stage),
    );
    // It may have been taken off while that went on
    if (this._session !== session) return;

    // React Three Fiber asks WebGLRenderer's manager here, which this is not
    this._store.getState().xr.disconnect();
    renderer.xr.setReferenceSpaceType("local");
    renderer.xr.setFramebufferScaleFactor(PICTURE_SHARE);
    this._savings = new Savings(
      session,
      this._place.saveBy(renderer),
      isBatteryLow,
    );
    watchBattery();
    await renderer.setAnimationLoop(this._draw);
    await renderer.xr.setSession(session);
    renderer.xr.enabled = true;
    this._frames = 0;
    this._beganAt = performance.now();
    this._hasBegun = true;
    this._place.begin(session, stage);
    // Not waited for: the headset shows nothing until it has a picture
    void setPace(session);
  }

  /** @hot */
  protected readonly _draw = (time: number, frame?: XRFrame): void => {
    // The window's own, before the headset takes over
    if (!frame || !this._hasBegun) return;

    this._frames += 1;
    windowFrames.run(time);
    this.onFrame?.(time);
    this._savings?.track(time);
    this._place.track(frame, time, this._stage());
    advance(time, true, this._store.getState());
  };

  /** Gives the page back. The headset can end it too, without a word before. */
  protected readonly _leave = (): void => {
    const stage = this._stage();
    const { renderer } = stage;

    this._session = null;
    this._hasBegun = false;
    windowFrames.release();
    renderer.xr.enabled = false;
    renderer.xr.setReferenceSpace(null as never);
    void renderer.setAnimationLoop(null);
    this._place.end(stage);
    this._isOpen = false;
    this.onLeave?.();
    this._tell();
    this._savings = null;
  };

  /** Also of one that never had a picture, or nobody would hear of it. */
  protected _tell(): void {
    if (this._askedAt === 0) return;

    const now = performance.now();
    const beganAt = this._frames === 0 ? now : this._beganAt;
    const seconds = (now - beganAt) / 1000;

    record(this._place.name, {
      seconds: Math.round(seconds),
      framesPerSecond: Math.round(this._frames / Math.max(seconds, 1)),
      saved: this._savings?.count ?? 0,
      secondsInTheDark: Math.round((beganAt - this._askedAt) / 1000),
    });
    this._frames = 0;
    this._askedAt = 0;
  }

  protected _giveUp(): void {
    this._place.onChange({ hasFailed: true });
    // Its end gives the page back
    if (this._session) void this._session.end();
    else {
      this._isOpen = false;
      windowFrames.release();
      this._place.onChange({ isOpen: false });
    }
  }
}
