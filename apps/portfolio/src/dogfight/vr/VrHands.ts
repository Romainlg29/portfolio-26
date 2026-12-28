import { Quaternion } from "three";
import type { Combat } from "../combat/Combat";
import { isFlying } from "../combat/useDogfight";
import { nextCamera, toggleHelmet } from "../hud/useHelmet";
import type { HelmetSetting } from "@/jet/cockpit/seat";
import { hasBoard } from "@/jet/cockpit/boardOnScreen";
import { shapeStick } from "../input/Controller";
import {
  type JetAction,
  type Demand,
  FULL_THROTTLE,
  type InputDevice,
} from "../input/PilotInput";
import { type Lean, leanOf, PUSH_METERS } from "./lean";

export type Side = "left" | "right";

/** The buttons of the browser's "xr-standard" layout. */
const TRIGGER = 0;
const GRIP = 1;
const STICK = 3;
const LOWER = 4;
const UPPER = 5;
const AXES = { across: 2, down: 3 } as const;
const PRESSED = 0.5;

/** How fast a thumb moves the lever that its hand holds, of all it has. */
const THUMB_SHARE_A_SECOND = 0.6;

const GUN_PULSE = { strength: 0.35, milliseconds: 40, everySeconds: 0.06 };
const HIT_PULSE = { strength: 1, milliseconds: 180 };
const LAUNCH_PULSE = { strength: 0.7, milliseconds: 90 };
/** As a hand closes round the stick or the lever. */
const GRAB_PULSE = { strength: 0.4, milliseconds: 25 };
const HOLD_PULSE = { strength: 0.5, milliseconds: 30 };

/** Held so long, a button does its other thing. */
const HELD_MILLISECONDS = 450;
const UP = -1;

type HeldAction =
  | JetAction
  | HelmetSetting
  | "switchRadar"
  | "nextCamera"
  | "openMenu"
  | "touch"
  | "touchHeld"
  | "showMissile";

/**
 * A button that does a second thing when it is held does its first as it is let
 * go of, but the one that cannot wait.
 */
type Press = {
  side: Side;
  button: number;
  action: HeldAction;
  held?: HeldAction;
  isAtOnce?: boolean;
};

/**
 * Where each command of the flat page is, but those a switch or a screen of the
 * cockpit has, and the left trigger, which is left for locking by the helmet.
 */
const PRESSES: readonly Press[] = [
  {
    side: "right",
    button: TRIGGER,
    action: "touch",
    held: "touchHeld",
    isAtOnce: true,
  },
  {
    side: "right",
    button: LOWER,
    action: "launch",
    held: "showMissile",
    isAtOnce: true,
  },
  {
    side: "right",
    button: UPPER,
    action: "switchWeapon",
    held: "seeThrough",
  },
  { side: "right", button: STICK, action: "centerLook", held: "nextCamera" },
  {
    side: "left",
    button: TRIGGER,
    action: "touch",
    held: "touchHeld",
    isAtOnce: true,
  },
  {
    side: "left",
    button: LOWER,
    action: "releaseDecoy",
    held: "releaseChaff",
    isAtOnce: true,
  },
  { side: "left", button: UPPER, action: "openMenu", held: "switchRadar" },
  {
    side: "left",
    button: STICK,
    action: "toggleLimiter",
    held: "helmetMarks",
  },
];

/** One hand's controller, and how it is held. */
type Hand = {
  pad: Gamepad | null;
  isTracked: boolean;
  readonly attitude: Quaternion;
  /** Along the jet, metres: ahead is less */
  along: number;
  /** Where it took hold of its stick or lever */
  readonly heldAttitude: Quaternion;
  heldAlong: number;
  heldShare: number;
  isHolding: boolean;
};

const createHand = (): Hand => ({
  pad: null,
  isTracked: false,
  attitude: new Quaternion(),
  along: 0,
  heldAttitude: new Quaternion(),
  heldAlong: 0,
  heldShare: 0,
  isHolding: false,
});

/** @hot */
const pressOf = ({ pad }: Hand, button: number): number =>
  pad?.buttons[button]?.value ?? 0;

/** @hot */
const tiltOf = ({ pad }: Hand, axis: number): number =>
  shapeStick(pad?.axes[axis] ?? 0);

const pulse = ({ pad }: Hand, strength: number, milliseconds: number): void => {
  const motors = (
    pad as {
      hapticActuators?: { pulse?: (value: number, time: number) => unknown }[];
    } | null
  )?.hapticActuators;

  motors?.[0]?.pulse?.(strength, milliseconds);
};

const clampShare = (share: number): number => Math.min(Math.max(share, 0), 1);

export type VrHandsOptions = {
  session: Pick<XRSession, "inputSources">;
  combat: Pick<Combat, "input" | "act" | "onEvent" | "isGunFiring">;
  onCenter: () => void;
  onMenu: () => void;
  /** Shows the missile that was launched last */
  onShowMissile: () => void;
  /**
   * Presses what a hand is on in the cockpit.
   * @returns Whether there was something, so that its trigger does no more
   */
  onTouch: (side: Side, isSure: boolean) => boolean;
};

/**
 * A headset's two controllers as stick and throttle. The thumbs fly, or whoever
 * squeezes a grip has the stick in that hand, or the lever.
 */
export class VrHands implements InputDevice {
  protected readonly _options: VrHandsOptions;
  protected readonly _hands: Readonly<Record<Side, Hand>> = {
    left: createHand(),
    right: createHand(),
  };
  /** By its place in the list: since when it is down, or `UP` */
  protected readonly _since = new Float64Array(PRESSES.length).fill(UP);
  /** And whether it was down long enough to do its other thing */
  protected readonly _wasHeld: boolean[] = PRESSES.map(() => false);
  protected readonly _lean: Lean = { pitch: 0, roll: 0 };
  protected readonly _stopFeeling: () => void;
  /** The trigger that chose the fight in the menu is no shot yet */
  protected _isTriggerFree = false;
  protected _untilPulse = 0;

  constructor(options: VrHandsOptions) {
    this._options = options;
    this._stopFeeling = options.combat.onEvent((event, { side }) => {
      if (event.type !== "hit" || event.on !== side) return;

      for (const hand of Object.values(this._hands)) {
        pulse(hand, HIT_PULSE.strength, HIT_PULSE.milliseconds);
      }
    });
  }

  /**
   * Takes in where the hands are, once a frame.
   * @hot
   */
  track(
    frame: Pick<XRFrame, "getPose">,
    space: XRReferenceSpace,
    milliseconds: number,
  ): void {
    this._hands.left.pad = null;
    this._hands.right.pad = null;
    for (const source of this._options.session.inputSources) {
      const { handedness, gamepad, gripSpace } = source;

      // A bare hand has no buttons to fly by
      if (handedness === "none" || !gamepad || source.hand) continue;

      const hand = this._hands[handedness];
      const pose = gripSpace ? frame.getPose(gripSpace, space) : null;

      hand.pad = gamepad;
      hand.isTracked = Boolean(pose);
      if (!pose) continue;

      const { orientation, position } = pose.transform;

      hand.attitude.set(
        orientation.x,
        orientation.y,
        orientation.z,
        orientation.w,
      );
      hand.along = position.z;
    }
    if (!isFlying()) this.release();
    this._press(milliseconds);
  }

  /** @hot */
  read(demand: Demand, seconds: number): void {
    if (!isFlying()) return;

    const { left, right } = this._hands;

    demand.roll += tiltOf(right, AXES.across);
    demand.pitch += tiltOf(right, AXES.down);
    this._readLeftThumb(demand);
    this._holdStick(right, demand);
    this._holdLever(left, seconds);

    const isTriggerIn = pressOf(right, TRIGGER) > PRESSED;

    if (!isTriggerIn) this._isTriggerFree = true;
    demand.isFiring ||= isTriggerIn && this._isTriggerFree;
    this._feelGun(seconds);
  }

  release(): void {
    const { left, right } = this._hands;

    if (left.isHolding) this._options.combat.input.lever.share = null;
    left.isHolding = false;
    right.isHolding = false;
    this._isTriggerFree = false;
  }

  dispose(): void {
    this.release();
    this._stopFeeling();
  }

  /**
   * A thumb that pushes the lever also slips aside: only the way it goes most
   * counts, or each change of speed would turn the nose.
   * @hot
   */
  protected _readLeftThumb(demand: Demand): void {
    const { left } = this._hands;
    const across = tiltOf(left, AXES.across);
    const down = tiltOf(left, AXES.down);

    if (Math.abs(across) > Math.abs(down)) demand.yaw += across;
    else demand.lever -= down;
  }

  /** @hot */
  protected _holdStick(hand: Hand, demand: Demand): void {
    if (pressOf(hand, GRIP) < PRESSED || !hand.isTracked) {
      hand.isHolding = false;

      return;
    }
    if (!hand.isHolding) {
      hand.isHolding = true;
      hand.heldAttitude.copy(hand.attitude).invert();
      pulse(hand, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
    }

    const lean = leanOf(hand.attitude, hand.heldAttitude, this._lean);

    demand.pitch += shapeStick(lean.pitch);
    demand.roll += shapeStick(lean.roll);
  }

  /**
   * The lever follows the hand that holds it, and that hand's thumb as well.
   * @hot
   */
  protected _holdLever(hand: Hand, seconds: number): void {
    const { controls, lever } = this._options.combat.input;

    if (pressOf(hand, GRIP) < PRESSED || !hand.isTracked) {
      // Where it is let go it stays
      if (hand.isHolding) lever.share = null;
      hand.isHolding = false;

      return;
    }
    if (!hand.isHolding) {
      hand.isHolding = true;
      hand.heldAlong = hand.along;
      hand.heldShare = controls.throttle / FULL_THROTTLE;
      pulse(hand, GRAB_PULSE.strength, GRAB_PULSE.milliseconds);
    }

    const down = tiltOf(hand, AXES.down);

    // As the rudder has it: only the way that the thumb goes most
    if (Math.abs(down) > Math.abs(tiltOf(hand, AXES.across))) {
      hand.heldShare = clampShare(
        hand.heldShare - down * THUMB_SHARE_A_SECOND * seconds,
      );
    }

    lever.share = clampShare(
      hand.heldShare + (hand.heldAlong - hand.along) / PUSH_METERS,
    );
  }

  /** @hot */
  protected _press(milliseconds: number): void {
    for (let index = 0; index < PRESSES.length; index += 1) {
      const press = PRESSES[index]!;
      const { side, button } = press;

      // A controller that drops out has let go of nothing: no tap
      if (!this._hands[side].pad) this._since[index] = UP;
      else if (pressOf(this._hands[side], button) > PRESSED) {
        this._down(index, press, milliseconds);
      } else this._up(index, press);
    }
  }

  /** @hot */
  protected _down(
    index: number,
    { side, action, held, isAtOnce }: Press,
    milliseconds: number,
  ): void {
    const since = this._since[index]!;

    if (since === UP) {
      this._since[index] = milliseconds;
      this._wasHeld[index] = false;
      if (held === undefined || isAtOnce === true) this._act(action, side);

      return;
    }
    // While the menu is up there is nothing to hold for
    if (
      held === undefined ||
      this._wasHeld[index] === true ||
      milliseconds - since < HELD_MILLISECONDS ||
      !isFlying()
    ) {
      return;
    }

    this._wasHeld[index] = true;
    this._act(held, side);
    pulse(this._hands[side], HOLD_PULSE.strength, HOLD_PULSE.milliseconds);
  }

  /** @hot */
  protected _up(index: number, { side, action, held, isAtOnce }: Press): void {
    if (this._since[index] === UP) return;

    this._since[index] = UP;
    if (
      held !== undefined &&
      isAtOnce !== true &&
      this._wasHeld[index] !== true
    ) {
      this._act(action, side);
    }
  }

  protected _act(action: HeldAction, side: Side): void {
    const { onCenter, onMenu, onTouch } = this._options;

    if (action === "openMenu") onMenu();
    // It centres the view from the menu too
    else if (action === "centerLook") onCenter();
    else if (isFlying()) this._fly(action, side, onTouch);
  }

  /** What only a jet that flies is asked. */
  protected _fly(
    action: Exclude<HeldAction, "openMenu" | "centerLook">,
    side: Side,
    onTouch: VrHandsOptions["onTouch"],
  ): void {
    const { combat } = this._options;

    if (action === "touch") this._touch(side, onTouch);
    else if (action === "touchHeld") {
      // Guards and the handle of the seat: never by the hand that shoots
      if (side === "left") onTouch(side, true);
    } else if (action === "showMissile") this._options.onShowMissile();
    else if (action === "nextCamera") toggleHelmet(nextCamera());
    else if (
      action === "seeThrough" ||
      action === "nightView" ||
      action === "thermalView" ||
      action === "helmetMarks"
    ) {
      toggleHelmet(action);
    } else {
      combat.act(action);
      if (action === "launch") {
        const { right } = this._hands;

        pulse(right, LAUNCH_PULSE.strength, LAUNCH_PULSE.milliseconds);
      }
    }
  }

  /** A trigger, on a switch or on nothing. */
  protected _touch(side: Side, onTouch: VrHandsOptions["onTouch"]): void {
    const hasPressed = onTouch(side, false);

    if (side === "right") {
      // One that pressed a switch fires no shot
      if (hasPressed) this._isTriggerFree = false;
    } else if (!hasPressed && !hasBoard()) {
      // The left one locks, when it is on nothing of the cockpit, and no menu
      // is up for it to press
      this._options.combat.act("lock");
    }
  }

  /** @hot */
  protected _feelGun(seconds: number): void {
    this._untilPulse -= seconds;
    if (!this._options.combat.isGunFiring || this._untilPulse > 0) return;

    this._untilPulse = GUN_PULSE.everySeconds;
    pulse(this._hands.right, GUN_PULSE.strength, GUN_PULSE.milliseconds);
  }
}
