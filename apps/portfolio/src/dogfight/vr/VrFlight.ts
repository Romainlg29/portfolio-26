import { advance, type RootStore } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { blurEdges } from "@/headset/edgeBlur";
import { type Saving, Savings } from "@/headset/Savings";
import { createEyes, PICTURE_SHARE, setPace } from "@/headset/session";
import { compilePasses } from "@/scene/rehearse";
import { compileHelmet } from "../scene/compileHelmet";
import { record } from "@/stats/record";
import type { Dogfight } from "../combat/Dogfight";
import { isFlying, useDogfight } from "../combat/useDogfight";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { keepWindowFrames } from "./keepWindowFrames";
import { VrCockpit } from "./VrCockpit";
import { useVr } from "./useVr";
import {
  COARSER_CLOUDS,
  COARSER_LAND,
  COARSEST_CLOUDS,
  NO_BUILDINGS,
  NO_SMOKE,
  PUFFS,
  restoreDetail,
} from "./wornDetail";

type VrFlightOptions = {
  store: RootStore;
  dogfight: Dogfight;
  display: HeadUpDisplay;
};

/** What a fight is drawn without once frames come late, the least missed first. */
const saveBy = (renderer: WebGPURenderer): readonly Saving[] => {
  const [more, most] = blurEdges(renderer);

  restoreDetail();

  return [
    more,
    COARSER_CLOUDS,
    COARSER_LAND,
    most,
    COARSEST_CLOUDS,
    NO_SMOKE,
    NO_BUILDINGS,
    PUFFS,
  ];
};

/**
 * Takes the visitor into the cockpit with a headset, and back to the page. In
 * between, the headset says when a frame is drawn, and not the window.
 */
export class VrFlight {
  protected readonly _store: RootStore;
  protected readonly _dogfight: Dogfight;
  protected readonly _display: HeadUpDisplay;
  protected _session: XRSession | null = null;
  protected _cockpit: VrCockpit | null = null;
  protected _restoreFrames: (() => void) | null = null;
  protected _savings: Savings | null = null;
  protected _frames = 0;
  protected _beganAt = 0;

  constructor({ store, dogfight, display }: VrFlightOptions) {
    this._store = store;
    this._dogfight = dogfight;
    this._display = display;
  }

  /**
   * Has to be called by a press: a browser asks for one.
   * @param granted The session of the page before, which needs none
   */
  async enter(granted?: XRSession): Promise<void> {
    if (this._session || useVr.getState().isOpen) return;

    useVr.setState({ isOpen: true, hasFailed: false });
    this._restoreFrames = keepWindowFrames();
    try {
      const session =
        granted ??
        (await navigator.xr!.requestSession("immersive-vr", {
          optionalFeatures: ["layers"],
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

  protected async _open(session: XRSession): Promise<void> {
    const state = this._store.getState();
    const { scene, xr, setFrameloop } = state;
    const renderer = state.renderer as WebGPURenderer;
    const camera = state.camera as PerspectiveCamera;

    this._cockpit = new VrCockpit({
      session,
      renderer,
      camera,
      scene,
      dogfight: this._dogfight,
      display: this._display,
    });
    scene.add(this._cockpit);
    // The page is not drawn now, or the shaders would be made for one eye again
    setFrameloop("never");
    const eyes = createEyes(camera);

    await compilePasses(renderer, [{ scene, camera: eyes, target: null }], {
      isAll: true,
    });
    await compileHelmet(renderer, scene, { camera: eyes, solid: null });
    // It is drawn without the seat, by an eye of its own
    await compilePasses(renderer, [this._cockpit.picturePass(scene)], {
      isAll: true,
      isLeftOut: (object) => object === this._cockpit,
    });
    // It may have been taken off while that went on
    if (this._session !== session) return;

    // React Three Fiber asks WebGLRenderer's manager here, which this is not
    xr.disconnect();
    renderer.xr.setReferenceSpaceType("local");
    renderer.xr.setFramebufferScaleFactor(PICTURE_SHARE);
    this._savings = new Savings(session, saveBy(renderer));
    await renderer.setAnimationLoop(this._draw);
    await renderer.xr.setSession(session);
    renderer.xr.enabled = true;
    this._dogfight.boot.wake();
    // Not waited for: the headset shows nothing until it has a picture
    void setPace(session);
    session.addEventListener("visibilitychange", this._pause);
    this._frames = 0;
    this._beganAt = performance.now();
    useVr.setState({ isShown: true });
  }

  /** @hot */
  protected readonly _draw = (time: number, frame?: XRFrame): void => {
    // The window's own, before the headset takes over
    if (!frame || !this._cockpit) return;

    this._frames += 1;
    this._savings?.track(time);
    this._cockpit.track(frame, time);
    this._cockpit.drawPicture(this._store.getState().scene, time);
    advance(time, true, this._store.getState());
  };

  /** While the headset's own menu is open, nobody flies. */
  protected readonly _pause = (): void => {
    if (this._session?.visibilityState !== "visible" && isFlying()) {
      useDogfight.setState({ isPaused: true });
    }
  };

  /** Gives the page back. The headset can end it too, without a word before. */
  protected readonly _leave = (): void => {
    const state = this._store.getState();
    const renderer = state.renderer as WebGPURenderer;
    const cockpit = this._cockpit;

    this._session = null;
    this._savings = null;
    this._cockpit = null;
    this._endFrames();
    renderer.xr.enabled = false;
    void renderer.setAnimationLoop(null);
    if (cockpit) {
      state.scene.remove(cockpit);
      cockpit.dispose();
    }
    if (isFlying()) useDogfight.setState({ isPaused: true });
    useVr.setState({ isOpen: false, isShown: false });
    state.setFrameloop("always");
    this._tell();
  };

  protected _tell(): void {
    const seconds = (performance.now() - this._beganAt) / 1000;

    if (this._frames === 0) return;

    record("dogfight-vr", {
      seconds: Math.round(seconds),
      framesPerSecond: Math.round(this._frames / seconds),
    });
    this._frames = 0;
  }

  protected _giveUp(): void {
    useVr.setState({ hasFailed: true });
    // Its end gives the page back
    if (this._session) void this._session.end();
    else {
      this._endFrames();
      useVr.setState({ isOpen: false });
    }
  }

  protected _endFrames(): void {
    this._restoreFrames?.();
    this._restoreFrames = null;
  }
}
