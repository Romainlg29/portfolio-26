import type { RootStore } from "@react-three/fiber";
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Raycaster,
} from "three";
import { buttonName } from "@/access/buttonName";
import { useOutlines } from "@/access/outlined";
import { OUTLINE_NAMES } from "@/access/outlineNames";
import { turnRound } from "@/access/useJetTurns";
import { ORDER, OVER_ALL } from "@/dogfight/vr/overlay";
import { currentRoute } from "@/router";
import { CockpitHand } from "./CockpitHand";
import { cockpitInReach } from "./cockpitInReach";
import { Plate } from "./Plate";
import { SceneHand } from "./SceneHand";
import type { Wearer } from "./Wearer";
import { goBack, WayPlates } from "./WayPlates";

/** How far a ray is drawn that meets nothing, and how far one reaches. */
const RAY_METERS = 1.2;
const REACH_METERS = 60;
/** In the seat nothing is farther off than this. */
const SEAT_METERS = 1.6;
const THICKNESS_METERS = 0.0025;
/** How high the name's plate is, a metre away, and how far over the ray. */
const NAME_METERS = 0.032;
const NAME_RAISED = 0.05;

/** The buttons of a controller: the thumbstick's own, then B or Y. */
const STICK = 3;
const UPPER = 5;
const PRESSED = 0.5;
/** Of the thumbstick's travel, where it begins to be meant, and is a flick. */
const DEAD_SHARE = 0.2;
const FLICK_SHARE = 0.7;
const PIXELS_A_SECOND = 1100;
/** A frame that came late scrolls no farther than this. */
const LONGEST_SECONDS = 0.1;

type HandsOptions = {
  session: XRSession;
  store: RootStore;
  wearer: Wearer;
};

/** A thumbstick is the second one there is: the first is a touchpad's. */
const ACROSS = 2;
const DOWN = 3;

const nameOfOutline = (): string | null => {
  const { hovered } = useOutlines.getState();

  if (hovered === null) return null;

  return hovered === "button"
    ? buttonName()
    : (OUTLINE_NAMES.get(hovered) ?? null);
};

/**
 * What the wearer's hands do in the hangar: the one that last pressed points,
 * and its trigger, or its fingertips together, press. The thumbstick scrolls a
 * console and goes round the jet, and B goes back.
 */
export class Hands extends Group {
  protected readonly _session: XRSession;
  protected readonly _wearer: Wearer;
  protected readonly _scene: SceneHand;
  protected readonly _cockpit = new CockpitHand();
  protected readonly _ways: WayPlates;
  protected readonly _name = new Plate(NAME_METERS);
  protected readonly _ray = new Mesh(
    new BoxGeometry(1, 1, 1).translate(0, 0, -0.5),
    new MeshBasicMaterial({ ...OVER_ALL, opacity: 0.7 }),
  );
  protected readonly _raycaster = new Raycaster(
    undefined,
    undefined,
    0,
    REACH_METERS,
  );
  protected readonly _listening = new AbortController();
  /** Gives the page back */
  protected readonly _leave: () => void;
  /** The hand that points, or null until one is seen */
  protected _source: XRInputSource | null = null;
  protected _isOnWay = false;
  protected _isStickAside = false;
  protected readonly _down = new Set<string>();
  protected _last = 0;

  constructor({ session, store, wearer }: HandsOptions) {
    super();

    const { signal } = this._listening;

    this._session = session;
    this._wearer = wearer;
    this._scene = new SceneHand(store);
    this._leave = () => void session.end();
    this._ways = new WayPlates(this._leave);
    this._ray.renderOrder = ORDER.ray;
    this._ray.frustumCulled = false;
    this._ray.visible = false;
    this.add(this._ray, this._name, this._ways);
    session.addEventListener("selectstart", this._take, { signal });
    session.addEventListener("select", this._press, { signal });
    session.addEventListener("selectend", this._letGo, { signal });
  }

  /** Hangs the ways out where the visitor now is. */
  arrive(): void {
    this._scene.leave();
    this._cockpit.leave();
    this._ways.hangBy(this._wearer.stance);
  }

  /** Takes in where the hand points, and what the buttons do. */
  track(frame: XRFrame, milliseconds: number): void {
    const seconds = Math.min(
      LONGEST_SECONDS,
      (milliseconds - this._last) / 1000,
    );

    this._last = milliseconds;
    this._follow(frame);
    for (const source of this._session.inputSources) this._readButtons(source);
    this._scroll(this._stickAlong(DOWN), seconds);
    this._turn(this._stickAlong(ACROSS));
  }

  /** Turns the name to the eyes, and keeps it as large at any distance. */
  faceTo(camera: PerspectiveCamera): void {
    const { _name: name } = this;

    if (!name.visible) return;

    const meters = name.position.distanceTo(camera.position);

    name.scale.setScalar(meters);
    name.position.y += meters * NAME_RAISED;
    name.quaternion.copy(camera.quaternion);
  }

  override dispose(): void {
    this._listening.abort();
    this._cockpit.leave();
    this._scene.dispose();
    this._ways.dispose();
    this._name.dispose();
    this._ray.geometry.dispose();
    this._ray.material.dispose();
  }

  /** The right hand points until the other one presses. */
  protected _sourceNow(): XRInputSource | null {
    const sources = [...this._session.inputSources];

    if (!this._source || !sources.includes(this._source)) {
      this._source =
        sources.find(({ handedness }) => handedness === "right") ??
        sources[0] ??
        null;
    }

    return this._source;
  }

  /** Points where the hand does, if the headset sees it. */
  protected _follow(frame: XRFrame): void {
    const source = this._sourceNow();
    const space = this._wearer.space;
    const pose = source && space && frame.getPose(source.targetRaySpace, space);

    this._ray.visible = Boolean(pose);
    this._name.visible = false;
    if (!pose) return;

    this._aim(pose.transform);
    this._point();
  }

  protected _aim({ position, orientation }: XRRigidTransform): void {
    const { ray } = this._raycaster;
    const { x, y, z, w: real } = orientation;

    this._ray.position.set(position.x, position.y, position.z);
    this._ray.quaternion.set(x, y, z, real);
    ray.origin.copy(this._ray.position);
    ray.direction.set(0, 0, -1).applyQuaternion(this._ray.quaternion);
  }

  /** Finds what the hand is on, the nearest way out first. */
  protected _point(): void {
    const { _raycaster: raycaster } = this;
    const toWay = this._ways.reach(raycaster);
    const isSeated = cockpitInReach() !== null;

    this._isOnWay = toWay !== null;
    if (this._isOnWay) {
      this._scene.leave();
      this._cockpit.leave();
      this._show(toWay, null);
    } else if (isSeated) {
      raycaster.far = SEAT_METERS;
      this._show(this._cockpit.reach(raycaster), this._cockpit.words);
      raycaster.far = REACH_METERS;
    } else {
      this._show(this._scene.reach(raycaster), nameOfOutline());
    }
  }

  protected _show(meters: number | null, name: string | null): void {
    this._ray.scale.set(
      THICKNESS_METERS,
      THICKNESS_METERS,
      meters ?? RAY_METERS,
    );
    this._name.visible = meters !== null && name !== null;
    if (meters === null || name === null) return;

    this._name.say(name);
    this._raycaster.ray.at(meters, this._name.position);
  }

  protected readonly _take = ({
    inputSource,
    frame,
  }: XRInputSourceEvent): void => {
    if (inputSource !== this._source) {
      this._cockpit.leave();
      this._scene.leave();
      this._source = inputSource;
      this._follow(frame);
    }
    if (this._isOnWay) return;
    if (cockpitInReach()) this._cockpit.take(this._raycaster);
    else this._scene.take();
  };

  protected readonly _press = ({ inputSource }: XRInputSourceEvent): void => {
    if (inputSource !== this._source) return;
    if (this._isOnWay) this._ways.press();
    else if (!cockpitInReach()) this._scene.letGo(true);
  };

  protected readonly _letGo = ({ inputSource }: XRInputSourceEvent): void => {
    if (inputSource !== this._source) return;

    this._cockpit.letGo();
    if (!cockpitInReach()) this._scene.letGo(false);
  };

  protected _readButtons({ gamepad, handedness }: XRInputSource): void {
    if (!gamepad) return;

    const { buttons } = gamepad;

    if (this._goesDown(buttons[UPPER], `${handedness} upper`)) {
      goBack(this._leave);
    }
    if (this._goesDown(buttons[STICK], `${handedness} stick`)) {
      this._wearer.center();
    }
  }

  /** Whether a button went down in this frame. */
  protected _goesDown(
    button: GamepadButton | undefined,
    name: string,
  ): boolean {
    const isDown = (button?.value ?? 0) > PRESSED;
    const wasDown = this._down.has(name);

    if (isDown) this._down.add(name);
    else this._down.delete(name);

    return isDown && !wasDown;
  }

  /** Whichever thumbstick is pushed the farthest, -1 to 1. */
  protected _stickAlong(axis: number): number {
    let farthest = 0;

    for (const { gamepad } of this._session.inputSources) {
      const share = gamepad?.axes[axis] ?? 0;

      if (Math.abs(share) > Math.abs(farthest)) farthest = share;
    }

    return farthest;
  }

  protected _scroll(share: number, seconds: number): void {
    if (Math.abs(share) < DEAD_SHARE) return;
    if (currentRoute().station !== "console") return;

    this._scene.scroll(share * seconds * PIXELS_A_SECOND);
  }

  /** Goes round the jet once for each flick. */
  protected _turn(share: number): void {
    const isAside = Math.abs(share) > FLICK_SHARE;

    if (isAside && !this._isStickAside && currentRoute().station === "jet") {
      turnRound(share > 0 ? 1 : -1);
    }
    this._isStickAside = isAside;
  }
}
