import {
  Color,
  DepthTexture,
  FloatType,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  type PlaneGeometry,
  RenderTarget,
  Scene,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { Dogfight } from "../combat/Dogfight";
import { isNightShown } from "../replay/shownViews";
import { CinemaDesk } from "./CinemaDesk";
import { nightTint } from "./NightSight";
import { createScreen } from "./pictureScreen";

/** Finer than the eyes see it, for its edges to be smooth. */
const PICTURE = { width: 1920, height: 1080 } as const;
const ASPECT = PICTURE.width / PICTURE.height;
const WIDTH_METERS = 3.6;
/** From the wearer's eyes. */
const PLACE = { x: 0, y: 0.28, z: -2.7 } as const;
const DARK = new Color(0x020304);
const LIGHT = { sky: 0xdfe8f0, ground: 0x30363c, strength: 6 } as const;

type CinemaOptions = {
  dogfight: Dogfight;
  /** The wearer's, to share its near and its far with */
  camera: PerspectiveCamera;
  /** Told as the wearer is taken to the screen, or back to their seat */
  onShow: (isOn: boolean) => void;
  /** Has the camera be where the eyes are now */
  onLook: (eyes: PerspectiveCamera) => void;
};

/**
 * Where who wears a headset sees what the page shows from outside the jet: a
 * replay, or a fight that they only watch. A camera that flies about would make
 * them sick, so they sit in the dark before a large screen that it is shown on.
 */
export class Cinema {
  /** What films it, as the window's own camera does on the page */
  readonly camera = new PerspectiveCamera();
  /** What the eyes see meanwhile, and nothing of the world */
  readonly room = new Scene();
  readonly desk: CinemaDesk;
  isOn = false;
  protected readonly _onShow: (isOn: boolean) => void;
  protected readonly _onLook: (eyes: PerspectiveCamera) => void;
  protected readonly _target = new RenderTarget(PICTURE.width, PICTURE.height, {
    type: HalfFloatType,
    depthTexture: new DepthTexture(PICTURE.width, PICTURE.height, FloatType),
  });
  protected readonly _screen: Mesh<PlaneGeometry, MeshBasicMaterial>;

  constructor({ dogfight, camera, onShow, onLook }: CinemaOptions) {
    this._onShow = onShow;
    this._onLook = onLook;
    this.desk = new CinemaDesk(dogfight);
    this.camera.near = camera.near;
    this.camera.far = camera.far;
    this.camera.aspect = ASPECT;
    this._screen = new Mesh(
      createScreen(WIDTH_METERS, WIDTH_METERS / ASPECT),
      new MeshBasicMaterial({ map: this._target.texture, fog: false }),
    );
    this._screen.position.set(PLACE.x, PLACE.y, PLACE.z);
    this.room.background = DARK;
    this.room.add(
      this._screen,
      this.desk,
      new HemisphereLight(LIGHT.sky, LIGHT.ground, LIGHT.strength),
    );
  }

  /** @hot */
  show(isOn: boolean): void {
    if (isOn !== this.isOn) {
      this.isOn = isOn;
      this._onShow(isOn);
    }
    if (isOn) this._fit();
  }

  /**
   * Draws the world on the screen, and then the screen for both eyes.
   * @param eyes The camera that is worn
   * @hot
   */
  draw(renderer: WebGPURenderer, scene: Scene, eyes: PerspectiveCamera): void {
    const before = renderer.getRenderTarget();
    const { color } = this._screen.material;

    this.desk.follow();
    renderer.setRenderTarget(this._target);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(before);
    // The page's picture is tinted as a whole, and so is this one
    if (isNightShown()) nightTint(color);
    else color.set(0xffffff);
    this._onLook(eyes);
    renderer.render(this.room, eyes);
  }

  dispose(): void {
    this.desk.dispose();
    this._target.depthTexture?.dispose();
    this._target.dispose();
    this._screen.geometry.dispose();
    this._screen.material.dispose();
  }

  /**
   * What films for the page makes room for its keys, and is as wide as it is.
   * @hot
   */
  protected _fit(): void {
    const { camera } = this;

    if (camera.aspect === ASPECT && camera.view === null) return;

    camera.view = null;
    camera.aspect = ASPECT;
    camera.updateProjectionMatrix();
  }
}
