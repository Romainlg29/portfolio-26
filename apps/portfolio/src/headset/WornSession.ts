import { advance, type RootStore } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { record } from "@/stats/record";
import { keepWindowFrames } from "./keepWindowFrames";
import { type Saving, Savings } from "./Savings";
import { PICTURE_SHARE, setPace } from "./session";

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
  /** Makes all that the first picture takes: the headset shows nothing yet */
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
  protected readonly _store: RootStore;
  protected readonly _place: WornPlace;
  protected _isOpen = false;
  protected _session: XRSession | null = null;
  protected _restoreFrames: (() => void) | null = null;
  protected _savings: Savings | null = null;
  protected _hasBegun = false;
  protected _frames = 0;
  protected _beganAt = 0;

  constructor(store: RootStore, place: WornPlace) {
    this._store = store;
    this._place = place;
  }

  /**
   * Has to be called by a press: a browser asks for one.
   * @param granted The session of the page before, which needs none
   */
  async enter(granted?: XRSession): Promise<void> {
    if (this._isOpen) return;

    this._isOpen = true;
    this._place.onChange({ isOpen: true, hasFailed: false });
    this._restoreFrames = keepWindowFrames();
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

    // The page is not drawn now, or the shaders would be made for one eye again
    stage.setFrameloop("never");
    await this._place.prepare(session, stage);
    // It may have been taken off while that went on
    if (this._session !== session) return;

    // React Three Fiber asks WebGLRenderer's manager here, which this is not
    this._store.getState().xr.disconnect();
    renderer.xr.setReferenceSpaceType("local");
    renderer.xr.setFramebufferScaleFactor(PICTURE_SHARE);
    this._savings = new Savings(session, this._place.saveBy(renderer));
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
    this._endFrames();
    renderer.xr.enabled = false;
    renderer.xr.setReferenceSpace(null as never);
    void renderer.setAnimationLoop(null);
    this._place.end(stage);
    this._isOpen = false;
    this._tell();
    this._savings = null;
  };

  protected _tell(): void {
    if (this._frames === 0) return;

    const seconds = (performance.now() - this._beganAt) / 1000;

    record(this._place.name, {
      seconds: Math.round(seconds),
      framesPerSecond: Math.round(this._frames / seconds),
      saved: this._savings?.count ?? 0,
    });
    this._frames = 0;
  }

  protected _giveUp(): void {
    this._place.onChange({ hasFailed: true });
    // Its end gives the page back
    if (this._session) void this._session.end();
    else {
      this._isOpen = false;
      this._endFrames();
      this._place.onChange({ isOpen: false });
    }
  }

  protected _endFrames(): void {
    this._restoreFrames?.();
    this._restoreFrames = null;
  }
}
