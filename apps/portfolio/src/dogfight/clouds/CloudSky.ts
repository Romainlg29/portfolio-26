import { type CloudQuality, Clouds } from "@earthkit/clouds";
import type { Atmosphere, Earth } from "@earthkit/globe";
import type { PluginContext, PluginFrame } from "@earthkit/globe/plugin";
import { Matrix4, PerspectiveCamera, type Object3D, type Vector3 } from "three";
import type { Node, WebGPURenderer } from "three/webgpu";
import { SUN_DIRECTION } from "../scene/air";
import { SeaFrame } from "../scene/seaFrame";
import { isStormy } from "../sky/airOf";
import type { Sky } from "../net/messages";
import { createCloudAir } from "./cloudAir";
import { CloudProbe } from "./CloudProbe";

const MIDDLE = { longitude: 8.665, latitude: 42.27 };

/** A fair weather sky: cumulus over the summits, well under where the jets meet. */
const WEATHER = {
  coverage: 0.38,
  altitudeMeters: 2100,
  thicknessMeters: 1100,
  cloudSizeMeters: 2600,
  weatherSizeMeters: 40_000,
  windMetersPerSecond: 8,
  windDirectionDegrees: 260,
  windFollowsDate: false,
  overcast: false,
  shadows: false,
  seed: 23,
} as const;

/** How high the middle of its clouds is. */
export const CLOUD_MIDDLE_METERS =
  WEATHER.altitudeMeters + WEATHER.thicknessMeters / 2;

/**
 * The same sky where the device is too slow for clouds with a volume, and
 * earthkit draws a flat layer. That has no gaps in a cloud, nor soft edges: as
 * many and as thick ones were a white sheet over the land.
 */
const FLAT_WEATHER = {
  ...WEATHER,
  coverage: 0.17,
  cloudSizeMeters: 900,
  densityScale: 0.04,
} as const;
/**
 * Under a storm and over it `StormDeck` is all the cloud there is: it costs a
 * fraction of a deck with a volume, and hides the same from everybody.
 */
const NONE = { ...WEATHER, coverage: 0, densityScale: 0 } as const;

/** @param isFlat Whether earthkit draws no volume */
const weatherOf = (sky: Sky, isFlat: boolean) => {
  if (isStormy(sky)) return NONE;

  return isFlat ? FLAT_WEATHER : WEATHER;
};

/** How often it is looked whether earthkit gave the volume up, or took it back. */
const LOOKS_EVERY_SECONDS = 0.5;

/** Any day: the wind does not follow it. */
const DATE = new Date("2026-04-25T14:00:00Z");

type Build = (inputs: object) => Node;

/** What the clouds are drawn from: the picture of what is solid, and how far it is. */
export type Backdrop = {
  color: Node<"vec4">;
  depth: Node<"float">;
  disposeOnRebuild: (resource: { dispose: () => void }) => void;
};

/**
 * earthkit's clouds, without an earthkit globe: this stands in for the little of
 * one that the plugin asks for, so that its pass can be put in a pipeline of
 * this page's own. It sees them from a camera of its own, which stands on the
 * globe where the page's stands in the arena.
 */
export class CloudSky {
  protected readonly _clouds: Clouds;
  protected readonly _frame = new SeaFrame(MIDDLE.longitude, MIDDLE.latitude);
  protected readonly _fromScene = new Matrix4();
  protected readonly _camera = new PerspectiveCamera();
  protected readonly _air: Atmosphere;
  protected readonly _leaving: (() => void)[] = [];
  protected readonly _sun = SUN_DIRECTION.clone();
  protected _isFlat = false;
  protected _sky: Sky = "day";
  protected _untilLook = 0;
  protected _build: Build | null = null;
  /** What the plugin is told of each frame, written over for each */
  protected readonly _frameTold = {
    deltaSeconds: 0,
    morph: 0,
    camera: this._camera,
    renderer: null as WebGPURenderer | null,
  };
  protected _update: ((frame: PluginFrame) => unknown) | null = null;

  /** @param quality By itself it is the finest that frames leave room for */
  constructor(quality: CloudQuality | "auto" = "auto") {
    this._camera.matrixAutoUpdate = false;
    this._camera.matrixWorldAutoUpdate = false;
    // The sun's way, from the arena's axes to the globe's
    this._frame.follow(this._camera.position);
    this._sun.transformDirection(
      this._fromScene.copy(this._frame.matrixWorld).invert(),
    );
    this._air = createCloudAir(this._sun);
    // Nothing above 'high', which already is more than the jets leave room for
    this._clouds = new Clouds({
      ...WEATHER,
      quality,
      highestQuality: "high",
    });
    this._clouds.install(this._createContext());
  }

  /**
   * The clouds over a backdrop, as a node of a pipeline's output.
   * @param camera The page's, which is looked through
   */
  compose(camera: PerspectiveCamera, backdrop: Backdrop): Node<"vec4"> {
    if (!this._build) throw new Error("earthkit's clouds gave no pass");

    this._look(camera);

    return this._build({
      ...backdrop,
      camera: this._camera,
      scene: null as Object3D | null,
      atmosphere: this._air,
      requestFrame: () => {},
    }) as Node<"vec4">;
  }

  /** What tells of the clouds where the eye is. */
  createProbe(): CloudProbe {
    const { altitudeMeters, thicknessMeters } = WEATHER;

    return new CloudProbe(
      this._clouds,
      this._camera,
      this._sun,
      altitudeMeters + thicknessMeters,
    );
  }

  /** Has the clouds be those of a sky, from now on. */
  show(sky: Sky): void {
    if (sky === this._sky) return;

    this._sky = sky;
    this._clouds.setSettings(weatherOf(sky, this._isFlat));
  }

  /**
   * Moves the camera to where the eye is, and the clouds on with the wind.
   * @hot
   */
  follow(
    eye: Vector3,
    seconds: number,
    camera: PerspectiveCamera,
    renderer: WebGPURenderer,
  ): void {
    this._frame.follow(eye);
    this._look(camera);
    this._frameTold.deltaSeconds = seconds;
    this._frameTold.renderer = renderer;
    this._update?.(this._frameTold as unknown as PluginFrame);
    this._untilLook -= seconds;
    if (this._untilLook <= 0) this._suitVolume();
  }

  dispose(): void {
    for (const leave of this._leaving) leave();
    this._leaving.length = 0;
  }

  /** Has the weather be the one for what earthkit draws the clouds by. */
  protected _suitVolume(): void {
    const isFlat = this._clouds.inspect().volume === "off";

    this._untilLook = LOOKS_EVERY_SECONDS;
    if (isFlat === this._isFlat) return;

    this._isFlat = isFlat;
    // Numbers for the same shader: nothing is made anew
    this._clouds.setSettings(weatherOf(this._sky, isFlat));
  }

  /** @hot */
  protected _look(camera: PerspectiveCamera): void {
    const own = this._camera;

    camera.updateMatrixWorld();
    own.copy(camera, false);
    own.matrixAutoUpdate = false;
    own.matrixWorldAutoUpdate = false;
    own.matrixWorld.multiplyMatrices(
      this._fromScene.copy(this._frame.matrixWorld).invert(),
      camera.matrixWorld,
    );
    own.matrixWorldInverse.copy(own.matrixWorld).invert();
  }

  protected _createContext(): PluginContext {
    const earth = {
      atmosphere: this._air,
      date: DATE,
      loaded: true,
      requestFrame: () => {},
    } as unknown as Earth;
    const nothing = () => () => {};
    const context = {
      earth,
      registerRenderPass: ({ build }: { build: Build }) => {
        this._build = build;

        return () => {};
      },
      registerSkyLayer: nothing,
      registerSunShadow: nothing,
      trackLoading: () => {},
      onUpdate: (update: (frame: PluginFrame) => unknown) => {
        this._update = update;
      },
      onDispose: (leave: () => void) => {
        this._leaving.push(leave);
      },
    };

    return context as unknown as PluginContext;
  }
}
