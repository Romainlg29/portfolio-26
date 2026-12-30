import type { Act, Action, Demand, InputDevice } from "./PilotInput";
import { useControls } from "./useControls";
import { type HoldAction, isHoldAction } from "./ways";

/** The buttons of the browser's "standard" layout, by what they do. */
const FIRE = 0;
const ZOOM = 11;
const YAW = { left: 4, right: 5 } as const;
const LEVER = { less: 6, more: 7 } as const;
type Button = {
  button: number;
  action: Action;
  held?: Action;
  /** Does its action only when let go of soon: holding it is something else */
  isTap?: boolean;
};

/**
 * What each button does. One with a second thing to do, when it is held, does
 * its first as it is let go of.
 */
const ACTIONS: readonly Button[] = [
  { button: 1, action: "launch" },
  { button: 2, action: "releaseDecoy" },
  { button: 3, action: "lookAtFoe", held: "watchMissile" },
  { button: 8, action: "toggleLimiter", held: "putOutFire" },
  { button: 9, action: "openMenu", held: "nextPage" },
  { button: 10, action: "toggleBrake" },
  // Held, it zooms
  { button: ZOOM, action: "lock", isTap: true },
  { button: 12, action: "switchWeapon", held: "seeThrough" },
  { button: 13, action: "releaseChaff", held: "toggleGear" },
  { button: 14, action: "nextTarget", held: "nextCamera" },
  { button: 15, action: "switchRadar", held: "helmetMarks" },
];
const AXES = { roll: 0, pitch: 1, lookRight: 2, lookUp: 3 } as const;

const DEAD_SHARE = 0.12;
/** Fine near the middle, and all of it at the rim. */
const CURVE = 1.6;
const PRESSED = 0.5;
const HELD_SECONDS = 0.45;

/**
 * How far a thumb means to go, of how far its stick is.
 * @hot
 */
export const shapeStick = (value: number): number => {
  const reach = (Math.abs(value) - DEAD_SHARE) / (1 - DEAD_SHARE);

  return reach <= 0 ? 0 : Math.sign(value) * Math.min(reach, 1) ** CURVE;
};

const tiltOf = ({ axes }: Gamepad, axis: number): number =>
  shapeStick(axes[axis] ?? 0);

const pressOf = ({ buttons }: Gamepad, button: number): number =>
  buttons[button]?.value ?? 0;

/** A controller: whichever was plugged in first and has a known layout. */
export class Controller implements InputDevice {
  protected readonly _act: Act;
  /** How long each button that is down has been, seconds */
  protected readonly _pressed = new Map<number, number>();
  /** What ends as each button is let go of */
  protected readonly _holds = new Map<number, HoldAction>();

  constructor(act: Act) {
    this._act = act;
  }

  /** @hot */
  read(demand: Demand, seconds: number): void {
    const pad = this._find();

    // One that drops out has let go of everything
    if (!pad) {
      this.release();

      return;
    }

    demand.roll += tiltOf(pad, AXES.roll);
    demand.pitch += tiltOf(pad, AXES.pitch);
    demand.yaw += pressOf(pad, YAW.right) - pressOf(pad, YAW.left);
    demand.lever += pressOf(pad, LEVER.more) - pressOf(pad, LEVER.less);
    demand.isFiring ||= pressOf(pad, FIRE) > PRESSED;
    demand.isZooming ||= pressOf(pad, ZOOM) > PRESSED;
    demand.lookRight += tiltOf(pad, AXES.lookRight);
    demand.lookUp -= tiltOf(pad, AXES.lookUp);
    this._pressKeys(pad, seconds);
  }

  release(): void {
    this._pressed.clear();
    for (const button of this._holds.keys()) this._end(button);
  }

  dispose(): void {
    this.release();
  }

  /** @hot */
  protected _pressKeys(pad: Gamepad, seconds: number): void {
    for (const button of ACTIONS) {
      if (pressOf(pad, button.button) > PRESSED) this._down(button, seconds);
      else this._up(button);
    }
  }

  /** @hot */
  protected _down(
    { button, action, held, isTap }: Button,
    seconds: number,
  ): void {
    const before = this._pressed.get(button);
    const lasted = before === undefined ? 0 : before + seconds;

    this._pressed.set(button, lasted);
    if (held === undefined && isTap !== true) {
      if (before === undefined) this._begin(button, action);
    } else if (
      held !== undefined &&
      lasted >= HELD_SECONDS &&
      lasted - seconds < HELD_SECONDS
    ) {
      this._begin(button, held);
    }
  }

  /** Does something once, or until its button is let go of. */
  protected _begin(button: number, action: Action): void {
    const isHold =
      isHoldAction(action) && useControls.getState().ways[action] === "hold";

    if (isHold) this._holds.set(button, action);
    this._act(action, isHold ? "begin" : "press");
  }

  protected _end(button: number): void {
    const action = this._holds.get(button);

    if (action === undefined) return;

    this._holds.delete(button);
    this._act(action, "end");
  }

  /** @hot */
  protected _up({ button, action, held, isTap }: Button): void {
    const lasted = this._pressed.get(button);

    if (lasted === undefined) return;

    this._pressed.delete(button);
    this._end(button);
    const actsNow = held !== undefined || isTap === true;

    if (actsNow && lasted < HELD_SECONDS) this._act(action, "press");
  }

  /** @hot */
  protected _find(): Gamepad | null {
    for (const pad of navigator.getGamepads()) {
      if (pad?.connected === true && pad.mapping === "standard") return pad;
    }

    return null;
  }
}
