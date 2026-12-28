import { TOUCH_DRAG_PIXELS } from "@/access/touches";
import type { HeadLook } from "../combat/HeadLook";
import { press, turnTo } from "@/jet/cockpit/actions";
import type { Raycaster } from "three";
import type { CockpitAim, Point, Reached } from "@/jet/cockpit/CockpitAim";
import type { Control } from "@/jet/cockpit/controls";
import { dropHandle, pullHandle, takeHandle } from "@/jet/cockpit/ejectPull";
import type { ScreenPoint } from "@/jet/cockpit/screens";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { flight } from "@/jet/settings";

/** Past this many pixels a press of a mouse is a drag. */
const DRAG_PIXELS = 7;
/** How far the throttle and a knob are pulled for all they have. */
const THROTTLE_PIXELS = 220;
const KNOB_PIXELS = 200;
/** On a picture this small a finger first brings a screen near. */
const SMALL_PIXELS = 700;
const LEANT_IN = 2.3;
/** Then the screen's top is this far down the picture, and its foot so much
 * farther: what is under the thumbs stays clear of it. */
const TOP_SHARE = 0.14;
const SCREEN_SHARE = 0.62;

/** What is pulled, and does not answer to a press. */
const PULLED = new Set(["throttle", "handle"]);

type Held = {
  control: Control | null;
  point: ScreenPoint | null;
  place: Point;
  isFinger: boolean;
  /** The control's share of travel when it was taken */
  from: number;
  right: number;
  down: number;
  isDragging: boolean;
};

const shareOf = ({ id, kind }: Control): number =>
  kind === "throttle"
    ? flight.values.throttle
    : (useCockpit.getState().knobs[id] ?? 0);

/**
 * The pilot's hand in a fight. With the mouse taken it reaches for what they
 * look at, the middle of the picture; a finger reaches where it comes down.
 * What it finds nothing under is left for the head to turn with.
 */
export class SeatHand {
  protected readonly _head: HeadLook;
  protected _aim: CockpitAim | null = null;
  protected _held: Held | null = null;
  protected _hasPressed = false;

  constructor(head: HeadLook) {
    this._head = head;
  }

  /** Whether it has something, so that no click does anything else. */
  get isBusy(): boolean {
    return this._held !== null;
  }

  /** Whether a screen was brought near, to read it. */
  get isLeantIn(): boolean {
    return this._head.zoom > 1;
  }

  /** Whether the last click was for the cockpit, and not for the head. */
  get hasPressed(): boolean {
    return this._hasPressed;
  }

  /** @returns How to take the cockpit away again */
  reachInto(aim: CockpitAim): () => void {
    this._aim = aim;

    return () => {
      if (this._aim !== aim) return;

      this.drop();
      this._aim = null;
    };
  }

  /**
   * What a hand held out in the cockpit is on: a headset's, whose ray is short.
   * @returns Whether there is something, which is written into `into`
   * @hot
   */
  reachAlong(ray: Raycaster, into: Reached): boolean {
    if (this._aim?.reachAlong(ray, into) !== true) return false;

    const kind = into.control?.kind;

    // The stick and the lever are held, and a press does nothing to them
    return kind !== "stick" && kind !== "throttle";
  }

  /**
   * The same from as far as the hand is, and only for the screens: a menu.
   * @hot
   */
  pointAlong(ray: Raycaster, into: Reached): boolean {
    return this._aim?.screenAlong(ray, into) === true;
  }

  /** Lights what such a hand is on, or nothing. */
  lightReached(found: Reached | null): void {
    this._aim?.hover(found?.point ?? null);
    this._aim?.light(found?.control ?? null);
  }

  /** Presses it: the handle of the seat only twice over, as a key does. */
  pressReached({ control, point }: Reached): void {
    if (control) press(control.id);
    else if (point) this._aim?.pressScreen(point);
  }

  /**
   * Lights what a press would reach.
   * @returns Whether there is something
   */
  lookAhead(): boolean {
    const aim = this._aim;

    if (!aim || this._held) return this._held !== null;

    const { control, point } = this._reach(this._middle(aim), false);
    const isOverTile = aim.hover(point);

    aim.light(control);

    return control !== null || isOverTile;
  }

  /** Lights nothing any more. */
  lookAway(): void {
    this._aim?.hover(null);
    this._aim?.light(null);
  }

  /**
   * @param place Where a finger came down, or null for what is looked at
   * @returns Whether there was something to take
   */
  take(place: Point | null): boolean {
    const aim = this._aim;

    this._hasPressed = false;
    if (!aim) return false;

    const isFinger = place !== null;
    const at = place ?? this._middle(aim);
    const { control, point } = this._reach(at, isFinger);
    const isOnTile = point !== null && aim.regionAt(point) !== null;

    if (!control && !isOnTile && !(point && isFinger)) {
      // A press on nothing leans back out
      if (isFinger) this.leanOut();

      return false;
    }

    this._held = {
      control,
      point,
      place: at,
      isFinger,
      from: control ? shareOf(control) : 0,
      right: 0,
      down: 0,
      isDragging: false,
    };
    this._hasPressed = true;
    aim.light(control);
    if (control?.kind === "handle") takeHandle();

    return true;
  }

  /**
   * Goes on by some pixels.
   * @returns Whether the hand keeps that to itself, and the head stays
   */
  move(right: number, down: number): boolean {
    const held = this._held;

    if (!held) return false;

    held.right += right;
    held.down += down;
    held.isDragging ||=
      Math.hypot(held.right, held.down) >
      (held.isFinger ? TOUCH_DRAG_PIXELS : DRAG_PIXELS);
    // As steady as a hand is while it presses
    if (!held.isDragging) return true;

    const { control, from } = held;

    if (control?.kind === "throttle") {
      turnTo(control, from - held.down / THROTTLE_PIXELS);
    } else if (control?.kind === "knob") {
      turnTo(control, from + (held.right - held.down) / KNOB_PIXELS);
    } else if (control?.kind === "handle") {
      pullHandle(-held.down);
    } else {
      this._held = null;
      this._aim?.light(null);

      return false;
    }

    return true;
  }

  /** Lets go, which presses what was not dragged. */
  letGo(): void {
    const held = this._held;

    this.drop();
    if (!held || held.isDragging) return;

    const { control, point, place, isFinger } = held;

    if (control) {
      if (!PULLED.has(control.kind)) press(control.id);
    } else if (point) {
      if (isFinger && this._isSmall() && this._head.zoom === 1) {
        this._leanInTo(place, point);
      } else this._aim?.pressScreen(point);
    }
  }

  /** Presses what is under a finger that came and went. */
  tap(place: Point): void {
    if (this.take(place)) this.letGo();
  }

  /**
   * Points at a place of a screen, and at none of the controls round it.
   * @param place Where in the picture, or null for nowhere
   * @returns Whether there is something to press
   */
  pointAt(place: Point | null): boolean {
    const aim = this._aim;

    return aim?.hover(place && aim.screenPoint(place)) ?? false;
  }

  /** Presses what a screen has at a place of the picture. */
  pressAt(place: Point): void {
    const aim = this._aim;
    const point = aim?.screenPoint(place);

    if (aim && point && aim.regionAt(point) !== null) aim.pressScreen(point);
  }

  /** Sits back from a screen that was brought near. */
  leanOut(): void {
    this._head.leanOut();
  }

  /** Lets go of it, and does nothing. */
  drop(): void {
    if (this._held?.control?.kind === "handle") dropHandle();
    this._held = null;
    this._aim?.light(null);
  }

  /** The stick is not for this hand: it flies, by keys, a pad or a thumb. */
  protected _reach(place: Point, isFinger: boolean) {
    const found = this._aim!.reach(place, isFinger);

    return found.control?.kind === "stick"
      ? { ...found, control: null }
      : found;
  }

  protected _middle({ size }: CockpitAim): Point {
    return { x: size.width / 2, y: size.height / 2 };
  }

  protected _isSmall(): boolean {
    const { width, height } = this._aim!.size;

    return Math.min(width, height) < SMALL_PIXELS;
  }

  /** Turns to where the finger is aside, and has the screen high enough. */
  protected _leanInTo({ x, y }: Point, { down }: ScreenPoint): void {
    const { size, tangents } = this._aim!;
    const shownAt = TOP_SHARE + down * SCREEN_SHARE;

    this._head.leanInTo({
      rightRadians: Math.atan(((x / size.width) * 2 - 1) * tangents.across),
      upRadians:
        Math.atan((1 - (y / size.height) * 2) * tangents.up) -
        Math.atan(((1 - shownAt * 2) * tangents.up) / LEANT_IN),
      zoom: LEANT_IN,
    });
  }
}
