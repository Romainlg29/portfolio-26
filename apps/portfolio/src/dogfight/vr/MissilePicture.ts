import {
  CanvasTexture,
  DepthTexture,
  FloatType,
  Group,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  type Raycaster,
  RenderTarget,
  SRGBColorSpace,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import { type Item, meetObject, type Met, type Panel } from "@/headset/panel";
import type { Pass } from "@/scene/rehearse";
import type { Dogfight } from "../combat/Dogfight";
import type { Watched } from "../combat/MissileWatch";
import { isFlying } from "../combat/useDogfight";
import { paintMissileView } from "../hud/paintMissileView";
import { Scope } from "../hud/Scope";
import { useHelmet } from "../hud/useHelmet";
import { PILOT_JET } from "../scene/ghost";
import { MissileCamera, WIDE_DEGREES } from "../scene/MissileCamera";
import { SkyDome } from "../scene/SkyDome";
import { nightTint } from "./NightSight";
import { ORDER, OVER_ALL } from "./overlay";
import { useVr } from "./useVr";

/** As sharp as a headset shows a thing of this size. */
const PICTURE_PIXELS = 640;
/** The words are laid out on so many units, each of them this many pixels. */
const SIDE = 360;
const PIXEL_RATIO = 2;
const WIDTH_METERS = 0.32;
/** So far left of the nose that no number of the visor is before it. */
const PLACE = { x: -0.46, y: 0.04, z: -0.6 } as const;
/** It is one more picture of the world, so not in every frame. */
const FRAMES_A_PICTURE = 3;
/** By day a display has to hold its own. */
const BRIGHTNESS = 1.6;
const EDGE = "rgba(157, 255, 176, 0.75)";
const LONGEST_FRAME_SECONDS = 0.25;

type MissilePictureOptions = {
  dogfight: Dogfight;
  scene: Object3D;
  /** What is only for the wearer to see, and hangs in no other picture */
  cockpit: Object3D;
  /** The wearer's, to share its near and its far with */
  camera: PerspectiveCamera;
  isCalm: boolean;
};

/** What was drawn has its first row at the top, and a plane has it at the foot. */
const createScreen = (): PlaneGeometry => {
  const plane = new PlaneGeometry(WIDTH_METERS, WIDTH_METERS);
  const { uv } = plane.attributes;

  for (let corner = 0; corner < uv!.count; corner += 1) {
    uv!.setY(corner, 1 - uv!.getY(corner));
  }

  return plane;
};

/**
 * The view from behind the visitor's missile, for who wears a headset: a small
 * picture that hangs in the cockpit. Their own eyes stay in the seat, as whoever
 * moves them makes the wearer sick.
 */
export class MissilePicture extends Group implements Panel {
  protected readonly _dogfight: Dogfight;
  protected readonly _isCalm: boolean;
  protected readonly _eye = new PerspectiveCamera(WIDE_DEGREES, 1);
  protected readonly _chase: MissileCamera;
  protected readonly _target: RenderTarget;
  protected readonly _marks: CanvasTexture;
  protected readonly _scope: Scope;
  protected readonly _screen: Mesh<PlaneGeometry, MeshBasicMaterial>;
  protected readonly _words: Mesh<PlaneGeometry, MeshBasicMaterial>;
  protected readonly _cockpit: Object3D;
  protected readonly _jet: Object3D | undefined;
  protected readonly _dome: SkyDome | undefined;
  /** A press puts it away until it is asked for again */
  protected readonly _away: Item = {
    name: "Put away",
    press: () => this._dogfight.combat.missileWatch.stop(),
  };
  protected _untilPicture = 0;
  protected _drawnAt = 0;

  constructor({
    dogfight,
    scene,
    cockpit,
    camera: like,
    isCalm,
  }: MissilePictureOptions) {
    super();
    this._cockpit = cockpit;
    this._jet = scene.getObjectByName(PILOT_JET);
    this._dome = scene.children.find((child) => child instanceof SkyDome);
    this._dogfight = dogfight;
    this._isCalm = isCalm;
    this._chase = new MissileCamera((x, z) =>
      dogfight.rules.groundHeight(x, z),
    );
    this._eye.near = like.near;
    this._eye.far = like.far;
    this._eye.updateProjectionMatrix();
    this._target = new RenderTarget(PICTURE_PIXELS, PICTURE_PIXELS, {
      type: HalfFloatType,
      depthTexture: new DepthTexture(PICTURE_PIXELS, PICTURE_PIXELS, FloatType),
    });

    const canvas = document.createElement("canvas");

    canvas.width = SIDE * PIXEL_RATIO;
    canvas.height = SIDE * PIXEL_RATIO;

    const context = canvas.getContext("2d")!;

    this._scope = new Scope(context, {
      context,
      side: SIDE,
      pixelRatio: PIXEL_RATIO,
      degrees: WIDE_DEGREES,
    });
    this._marks = new CanvasTexture(canvas);
    this._marks.colorSpace = SRGBColorSpace;
    this._marks.generateMipmaps = false;

    this._screen = new Mesh(
      createScreen(),
      // Nothing behind it is mixed in
      new MeshBasicMaterial({ ...OVER_ALL, map: this._target.texture }),
    );
    this._screen.renderOrder = ORDER.picture;
    this._words = new Mesh(
      new PlaneGeometry(WIDTH_METERS, WIDTH_METERS),
      new MeshBasicMaterial({ ...OVER_ALL, map: this._marks }),
    );
    this._words.material.color.setScalar(BRIGHTNESS);
    this._words.renderOrder = ORDER.words;
    this.add(this._screen, this._words);
    this.position.set(PLACE.x, PLACE.y, PLACE.z);
    this.lookAt(0, 0, 0);
    this.visible = false;
  }

  /** What its shaders are to be made for. */
  passOf(scene: Object3D): Pass {
    return { scene, camera: this._eye, target: this._target };
  }

  meet(raycaster: Raycaster): Met | null {
    const hit = this.visible ? meetObject(raycaster, this._screen) : null;

    return hit && { item: this._away, distance: hit.distance };
  }

  /** Nothing of it lights: its name is said by the hand. */
  light(): void {}

  /**
   * Shows the scene as the missile's follower sees it, before the frame of the
   * eyes is worked out: all in it still is where it was last drawn.
   * @param milliseconds When the frame is drawn
   * @hot
   */
  draw(renderer: WebGPURenderer, scene: Object3D, milliseconds: number): void {
    const { watched } = this._dogfight.combat.missileWatch;
    const isOpen = watched !== null && isFlying();

    if (!isOpen) {
      this._hide(watched === null);

      return;
    }
    if (!this.visible) this._show();
    this._untilPicture -= 1;
    if (this._untilPicture > 0) return;

    const { combat } = this._dogfight;
    const seconds = Math.min(
      (milliseconds - this._drawnAt) / 1000,
      LONGEST_FRAME_SECONDS,
    );

    this._untilPicture = FRAMES_A_PICTURE;
    this._drawnAt = milliseconds;
    this._chase.watch(this._eye, watched, combat.own.position, seconds);
    this._render(renderer, scene);
    this._tint();
    this._scope.begin(this._eye, PIXEL_RATIO);
    this._frame();
    this._write(watched);
    this._marks.needsUpdate = true;
  }

  override dispose(): void {
    this._hide(true);
    this._target.depthTexture?.dispose();
    this._target.dispose();
    this._marks.dispose();
    this._screen.geometry.dispose();
    this._screen.material.dispose();
    this._words.geometry.dispose();
    this._words.material.dispose();
  }

  /** The night view's tint, as `NightSight` has it round the picture. */
  protected _tint(): void {
    const { color } = this._screen.material;

    if (useHelmet.getState().isNightView) nightTint(color);
    else color.set(0xffffff);
  }

  protected _write(watched: Watched): void {
    const { combat } = this._dogfight;

    if (!combat.view) return;

    paintMissileView(this._scope, combat, combat.view, {
      watched,
      eye: this._eye.position,
      isCalm: this._isCalm,
      isInset: true,
    });
  }

  protected _show(): void {
    this.visible = true;
    this._untilPicture = 0;
    // The land is to be fine there too, and not only where the wearer looks
    useVr.setState({
      picture: { camera: this._eye, pixels: PICTURE_PIXELS },
    });
  }

  /** @param isOver Whether the next one is another missile */
  protected _hide(isOver: boolean): void {
    if (isOver) this._chase.cut();
    if (!this.visible) return;

    this.visible = false;
    useVr.setState({ picture: null });
  }

  /** @hot */
  protected _render(renderer: WebGPURenderer, scene: Object3D): void {
    const { _jet: jet, _dome: dome, _cockpit: cockpit } = this;
    const before = renderer.getRenderTarget();
    const wasShown = jet?.visible ?? false;

    // From outside there is no seat, and the jet round it is but a shell
    cockpit.visible = false;
    if (jet) jet.visible = false;
    // The missile is so far off that it would see past the wearer's sky
    dome?.follow(this._eye);
    renderer.setRenderTarget(this._target);
    renderer.render(scene as never, this._eye);
    renderer.setRenderTarget(before);
    if (jet) jet.visible = wasShown;
    cockpit.visible = true;
  }

  /** @hot */
  protected _frame(): void {
    const { context } = this._scope;

    context.strokeStyle = EDGE;
    context.lineWidth = 2;
    context.strokeRect(1, 1, SIDE - 2, SIDE - 2);
  }
}
