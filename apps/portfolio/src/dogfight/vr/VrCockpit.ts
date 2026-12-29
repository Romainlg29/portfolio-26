import {
  Group,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { Pass } from "@/scene/rehearse";
import { isCalm } from "@/scene/isCalm";
import type { WornHead } from "../combat/HeadLook";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { seatOffset } from "@/headset/seatPlace";
import { fightHints } from "@/deck/controllers";
import { cockpitInReach, leaveSeat } from "@/headset/cockpitInReach";
import { HandPair, type OtherUse } from "@/headset/HandPair";
import { ScreenCursor } from "@/headset/ScreenCursor";
import { hasBoard } from "@/jet/cockpit/boardOnScreen";
import { stopArranging, useArranging } from "../hud/arrange/useArranging";
import { ArrangeDesk } from "./ArrangeDesk";
import type { Head } from "./loose/hang";
import { HungItems } from "./loose/HungItems";
import { LoosePages } from "./loose/LoosePages";
import { Blackout } from "./Blackout";
import { useHelmet } from "../hud/useHelmet";
import { PLAIN } from "@/deck/arrangement";
import { useLook } from "@/deck/useLook";
import { useControls } from "../input/useControls";
import { markReversed, reverseDepth, seeAll } from "@/headset/eyes";
import { Cinema } from "./Cinema";
import { FrameRate } from "./FrameRate";
import { NightSight } from "./NightSight";
import { MissilePicture } from "./MissilePicture";
import { VrHands } from "./VrHands";
import { isTurnOfClouds } from "./turns";
import { useVr } from "./useVr";
import { VrVisor } from "./VrVisor";

const offset = new Vector3();

type VrCockpitOptions = {
  session: XRSession;
  renderer: WebGPURenderer;
  camera: PerspectiveCamera;
  scene: Object3D;
  dogfight: Dogfight;
  display: HeadUpDisplay;
};

/**
 * The seat as a headset has it: the wearer's head and hands are in the jet,
 * wherever in their room they sit. The menu is on the wide screen, as on the page.
 */
export class VrCockpit extends Group implements WornHead {
  /** Of the head, in the cockpit */
  readonly attitude = new Quaternion();

  protected readonly _session: XRSession;
  protected readonly _renderer: WebGPURenderer;
  protected readonly _camera: PerspectiveCamera;
  protected readonly _dogfight: Dogfight;
  protected readonly _display: HeadUpDisplay;
  /** The wearer's room, put so that their head is where the pilot's is */
  protected readonly _room = new Group();
  protected readonly _rate = new FrameRate();
  /** What the pilot has taken off the display, and out of the wide screen */
  protected readonly _hung = new HungItems();
  protected readonly _pages = new LoosePages();
  protected readonly _visor = new VrVisor(this._hung.sheet);
  protected readonly _head: Head = {
    place: new Vector3(),
    turn: this.attitude,
  };
  protected readonly _blackout = new Blackout();
  protected readonly _night = new NightSight();
  protected readonly _picture: MissilePicture;
  protected readonly _cinema: Cinema;
  protected readonly _arrangeDesk: ArrangeDesk;
  /** What the seat is in, while the world is seen from it */
  protected readonly _world: Object3D;
  protected readonly _pair: HandPair;
  protected readonly _cursor = new ScreenCursor();
  protected readonly _hands: VrHands;
  protected readonly _letGo: () => void;
  /** Hears no more of what the pilot puts on the buttons */
  protected readonly _forget: () => void;
  protected _isCentred = false;
  protected _last = 0;
  /** Whose own command to look ahead is heard */
  protected _heard: XRReferenceSpace | null = null;

  constructor(options: VrCockpitOptions) {
    super();

    const { session, renderer, camera, scene, dogfight, display } = options;
    const { combat } = dogfight;

    this._session = session;
    this._renderer = renderer;
    this._camera = camera;
    this._dogfight = dogfight;
    this._display = display;
    this._hands = this._createHands();
    this._letGo = combat.input.add(this._hands);
    this._picture = new MissilePicture({
      dogfight,
      scene,
      cockpit: this,
      camera,
      isCalm: isCalm(),
    });
    this._world = scene;
    this._arrangeDesk = new ArrangeDesk({
      arranger: display.arranger,
      visor: this._visor,
      hung: this._hung,
      pages: this._pages,
    });
    this._cinema = new Cinema({
      dogfight,
      camera,
      onShow: (isOn) => this._changePlace(isOn),
      onLook: (eyes) => this._lookFrom(eyes),
    });
    const { desk } = this._cinema;

    this._pair = new HandPair({
      session,
      panels: [this._arrangeDesk, this._picture, desk, this._pages],
      cursor: this._cursor,
    });
    this._hint();
    this._forget = useControls.subscribe(({ worn }, before) => {
      if (worn !== before.worn) this._hint();
    });
    this._room.add(this._pair);
    this.add(
      this._room,
      this._night,
      this._picture,
      this._pages,
      this._hung,
      this._arrangeDesk,
      this._visor,
      this._blackout,
    );
    combat.head.worn = this;
    useVr.setState({
      center: this._center,
      leave: this._leave,
      cinema: this._cinema,
    });
    display.wear(this._visor.face, this._visor.isDue);
  }

  protected _createHands(): VrHands {
    const { combat } = this._dogfight;

    return new VrHands({
      combat,
      cursor: this._cursor,
      onCenter: () => this.center(),
      onMenu: () => this._switchMenu(),
      onPlay: () => this._cinema.desk.togglePlay(),
      onShowMissile: () => combat.missileWatch.follow(),
    });
  }

  /** Has the way the wearer looks now be ahead. */
  center(): void {
    this._isCentred = false;
  }

  /**
   * Takes in where the head and the hands are, before a frame is worked out.
   * @hot
   */
  track(frame: XRFrame, time: number): void {
    const { xr } = this._renderer;
    const space = xr.getReferenceSpace();
    const { near, far } = this._camera;

    this._rate.add(time);
    const pose = frame.getViewerPose(space);

    this._hearReset(space);
    // For a moment at first the headset does not know where it is
    if (pose && !this._isCentred) this._sitDown(pose.transform);
    if (this._renderer.reversedDepthBuffer) {
      for (const eye of xr.getCamera().cameras) reverseDepth(eye, near, far);
      markReversed(xr.getCamera());
    }
    // The cockpit still is where it was last drawn, and so are the hands in it
    this._pair.track(frame, space!, this._room.quaternion);
    this._hands.track(this._pair, time);
    const seconds = (time - this._last) / 1000;

    if (this._cinema.isOn) this._cinema.desk.steer(this._pair, seconds);
    this._arrangeDesk.steer(this._pair, seconds);
    this._pair.act(this._otherUse, seconds);
    this._pair.faceTo(this._camera);
    this._last = time;
  }

  /** Writes what the buttons do on the cards over the hands. */
  protected _hint(): void {
    this._pair.left.hint(fightHints("left"));
    this._pair.right.hint(fightHints("right"));
  }

  /** The headset's own button to look ahead moves the room under the seat. */
  protected _hearReset(space: XRReferenceSpace | null): void {
    if (space === this._heard) return;

    this._heard?.removeEventListener("reset", this._center);
    this._heard = space;
    space?.addEventListener("reset", this._center);
  }

  /** What the shaders of the missile's picture are made for. */
  picturePass(scene: Object3D): Pass {
    return this._picture.passOf(scene);
  }

  /**
   * Draws the missile that is watched, if one is.
   * @hot
   */
  drawPicture(scene: Object3D, milliseconds: number): void {
    this._picture.draw(this._renderer, scene, milliseconds);
  }

  /** @hot */
  place(
    camera: PerspectiveCamera,
    seat: Vector3,
    jetAttitude: Quaternion,
  ): void {
    // All that is hung round the wearer goes with them
    this.position
      .copy(seat)
      .add(seatOffset(offset).applyQuaternion(jetAttitude));
    this.quaternion.copy(jetAttitude);
    this._lookFrom(camera);
    this.attitude.copy(this._room.quaternion).multiply(camera.quaternion);

    this._blackout.follow(camera, this._display.loss);
    this._night.follow(camera, this, useHelmet.getState().isNightView);
    this._hangAll(camera);
    this._tellRate();
  }

  /**
   * Hangs the display, and what was taken off it. All of it is still while it is laid
   * out: what goes with the head runs from who looks at it.
   * @hot
   */
  protected _hangAll(camera: PerspectiveCamera): void {
    const { _visor: visor, _hung: hung, _pages: pages, _head: head } = this;
    const isStill = useArranging.getState().isOn;
    const arrangement = useLook.getState().displays.worn ?? PLAIN;
    const isShown = !hasBoard();
    const isDue = isShown && !isTurnOfClouds();

    camera.getWorldPosition(head.place);
    this.worldToLocal(head.place);
    visor.visible = isShown;
    visor.follow(camera, isStill);
    hung.visible = isShown;
    hung.follow(arrangement, isStill ? null : head, isDue);
    pages.visible =
      isShown &&
      useDogfight.getState().stage === "fight" &&
      !this._dogfight.combat.isOut;
    if (!pages.visible) return;

    pages.follow(arrangement, isStill ? null : head);
    // In a frame that has neither the clouds nor the sheet to draw
    if (isDue && !hung.sheet.isDue) pages.draw(this._last);
  }

  /** Has the wearer's own camera be where their eyes are. @hot */
  protected _lookFrom(camera: PerspectiveCamera): void {
    const { xr } = this._renderer;

    if (camera.parent !== this._room) this._room.add(camera);
    this.updateMatrixWorld();
    xr.updateCamera(camera);
    seeAll(camera, xr.getCamera().cameras);
  }

  /** Takes the wearer to the screen, or back into the jet. */
  protected _changePlace(isAtScreen: boolean): void {
    (isAtScreen ? this._cinema.room : this._world).add(this);
    leaveSeat(isAtScreen);
    for (const part of [
      this._visor,
      this._hung,
      this._pages,
      this._blackout,
      this._night,
    ]) {
      part.visible = false;
    }
    if (!isAtScreen) return;

    this.position.set(0, 0, 0);
    this.quaternion.identity();
  }

  override dispose(): void {
    const { combat } = this._dogfight;

    combat.head.worn = null;
    combat.head.reset();
    this._letGo();
    this._forget();
    this._hearReset(null);
    this._display.wear(null);
    this._camera.removeFromParent();
    this._camera.scale.setScalar(1);
    this._visor.dispose();
    this._hung.dispose();
    this._pages.dispose();
    this._blackout.dispose();
    this._night.dispose();
    this._picture.dispose();
    this._cinema.dispose();
    this._arrangeDesk.dispose();
    leaveSeat(false);
    useVr.setState({ cinema: null });
    this._pair.dispose();
  }

  /**
   * For the menu, once a second at most.
   * @hot
   */
  protected _tellRate(): void {
    const { perSecond } = this._rate;

    if (!hasBoard() || useVr.getState().framesPerSecond === perSecond) return;

    this._writeRate(perSecond);
  }

  protected _writeRate(framesPerSecond: number): void {
    useVr.setState({ framesPerSecond });
  }

  /** Puts the room where the head is now the pilot's, looking ahead. */
  protected _sitDown({ position, orientation }: XRRigidTransform): void {
    const { _room: room } = this;
    const { y, w: real } = orientation;

    // Only which way it faces: up stays up, however the head is held
    room.quaternion.set(0, -y, 0, real).normalize();
    room.position
      .set(-position.x, -position.y, -position.z)
      .applyQuaternion(room.quaternion);
    this._isCentred = true;
  }

  protected readonly _otherUse: OtherUse = ({ side }) =>
    this._hands.isHolding(side)
      ? (cockpitInReach()?.grips[side] ?? null)
      : null;

  protected readonly _center = (): void => this.center();

  protected readonly _leave = (): void => void this._session.end();

  protected _switchMenu(): void {
    const { stage, isPaused } = useDogfight.getState();

    if (useArranging.getState().isOn) {
      stopArranging();

      return;
    }
    if (stage !== "fight") {
      if (this._cinema.isOn) this._cinema.desk.leave();

      return;
    }
    if (isPaused) this._dogfight.goOn();
    else useDogfight.setState({ isPaused: true });
  }
}
