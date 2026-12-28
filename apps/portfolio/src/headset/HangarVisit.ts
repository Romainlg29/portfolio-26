import { advance, type RootStore } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { useJetSide } from "@/camera/jetSide";
import { viewOf } from "@/camera/stations";
import { keepWindowFrames } from "@/dogfight/vr/keepWindowFrames";
import type { PlanarReflection } from "@/hangar/PlanarReflection";
import { currentRoute, type Route } from "@/router";
import { compilePasses } from "@/scene/rehearse";
import { record } from "@/stats/record";
import { eyelids, openEyes } from "./eyelids";
import { Hands } from "./Hands";
import { pictureEye } from "./PictureEye";
import { blurEdges } from "./edgeBlur";
import { Savings } from "./Savings";
import { createEyes, keepEyesApart, PICTURE_SHARE, setPace } from "./session";
import type { Stance } from "./stances";
import { useHeadset } from "./useHeadset";
import { Wearer } from "./Wearer";

type HangarVisitOptions = { store: RootStore; reflection: PlanarReflection };

/** What a session changes of the page's camera, and three does not give back. */
type Lens = { fov: number; aspect: number };

/**
 * Has a headset show the hangar round its wearer, and gives the page back. In
 * between, the headset says when a frame is drawn, and not the window.
 */
export class HangarVisit {
  protected readonly _store: RootStore;
  protected readonly _reflection: PlanarReflection;
  protected _session: XRSession | null = null;
  protected _wearer: Wearer | null = null;
  protected _hands: Hands | null = null;
  protected _lens: Lens | null = null;
  protected _restoreFrames: (() => void) | null = null;
  /** Where the ways out were last hung */
  protected _stance: Stance | null = null;
  protected _route: Route | null = null;
  protected _savings: Savings | null = null;
  protected _frames = 0;
  protected _beganAt = 0;

  constructor({ store, reflection }: HangarVisitOptions) {
    this._store = store;
    this._reflection = reflection;
  }

  /**
   * Has to be called by a press: a browser asks for one.
   * @param granted The session of the page before, which needs none
   */
  async enter(granted?: XRSession): Promise<void> {
    if (useHeadset.getState().isOpen) return;

    useHeadset.setState({ isOpen: true, hasFailed: false });
    this._restoreFrames = keepWindowFrames();
    try {
      const session =
        granted ??
        (await navigator.xr!.requestSession("immersive-vr", {
          optionalFeatures: ["layers", "hand-tracking"],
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
    const view = viewOf(currentRoute(), useJetSide.getState().side);
    const wearer = new Wearer(renderer, view);

    this._lens = { fov: camera.fov, aspect: camera.aspect };
    this._hands = new Hands({ session, store: this._store, wearer });
    scene.add(this._hands);
    // The page is not drawn now, or the shaders would be made for one eye again
    setFrameloop("never");
    keepEyesApart(renderer, camera);
    await compilePasses(
      renderer,
      [{ scene, camera: createEyes(camera), target: null }],
      { isAll: true },
    );
    // It may have been taken off while that went on
    if (this._session !== session) return;

    // React Three Fiber asks WebGLRenderer's manager here, which this is not
    xr.disconnect();
    renderer.xr.setReferenceSpaceType("local");
    renderer.xr.setFramebufferScaleFactor(PICTURE_SHARE);
    this._savings = new Savings(session, blurEdges(renderer));
    await renderer.setAnimationLoop(this._draw);
    await renderer.xr.setSession(session);
    renderer.xr.enabled = true;
    this._show(wearer);
    // Not waited for: the headset shows nothing until it has a picture
    void setPace(session);
  }

  /** Opens the wearer's eyes in the hangar. */
  protected _show(wearer: Wearer): void {
    this._wearer = wearer;
    this._frames = 0;
    this._beganAt = performance.now();
    pictureEye.wear();
    this._reflection.touch();
    eyelids.cutTo(0);
    useHeadset.setState({ wearer });
    openEyes();
  }

  /** @hot */
  protected readonly _draw = (time: number, frame?: XRFrame): void => {
    // The window's own, before the headset takes over
    if (!frame || !this._wearer || !this._hands) return;

    this._frames += 1;
    this._savings?.track(time);
    this._wearer.track(frame);
    this._arrive();
    const state = this._store.getState();

    this._hands.track(frame, time);
    this._hands.faceTo(state.camera as PerspectiveCamera);
    advance(time, true, state);
  };

  /** Hangs the ways out anew once the wearer is somewhere else. @hot */
  protected _arrive(): void {
    const { stance } = this._wearer!;
    const route = currentRoute();

    if (stance === this._stance && route === this._route) return;

    this._stance = stance;
    this._route = route;
    this._hands!.arrive();
  }

  /** Gives the page back. The headset can end it too, without a word before. */
  protected readonly _leave = (): void => {
    const state = this._store.getState();
    const renderer = state.renderer as WebGPURenderer;

    this._session = null;
    this._savings = null;
    renderer.xr.enabled = false;
    renderer.xr.setReferenceSpace(null as never);
    void renderer.setAnimationLoop(null);
    if (this._hands) {
      state.scene.remove(this._hands);
      this._hands.dispose();
    }
    this._hands = null;
    this._wearer?.dispose();
    this._wearer = null;
    this._stance = null;
    pictureEye.takeOff();
    eyelids.cutTo(1);
    this._endFrames();
    this._giveBackCamera(state.camera as PerspectiveCamera);
    useHeadset.setState({ isOpen: false, wearer: null });
    this._reflection.touch();
    state.setFrameloop("demand");
    state.invalidate();
    this._tell();
  };

  protected _giveBackCamera(camera: PerspectiveCamera): void {
    if (!this._lens) return;

    Object.assign(camera, this._lens);
    camera.scale.setScalar(1);
    camera.updateProjectionMatrix();
    this._lens = null;
  }

  protected _tell(): void {
    if (this._frames === 0) return;

    const seconds = (performance.now() - this._beganAt) / 1000;

    record("hangar-vr", {
      seconds: Math.round(seconds),
      framesPerSecond: Math.round(this._frames / seconds),
    });
    this._frames = 0;
  }

  protected _giveUp(): void {
    useHeadset.setState({ hasFailed: true });
    // Its end gives the page back
    if (this._session) void this._session.end();
    else {
      this._endFrames();
      useHeadset.setState({ isOpen: false });
    }
  }

  protected _endFrames(): void {
    this._restoreFrames?.();
    this._restoreFrames = null;
  }
}
