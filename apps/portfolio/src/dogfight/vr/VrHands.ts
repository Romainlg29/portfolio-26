import { Quaternion } from "three";
import type { Combat } from "../combat/Combat";
import { isFlying } from "../combat/useDogfight";
import { shapeStick } from "../input/Controller";
import {
  type JetAction,
  type Demand,
  FULL_THROTTLE,
  type InputDevice,
} from "../input/PilotInput";

type Side = "left" | "right";

/** The buttons of the browser's "xr-standard" layout. */
const TRIGGER = 0;
const GRIP = 1;
const STICK = 3;
const LOWER = 4;
const UPPER = 5;
const AXES = { across: 2, down: 3 } as const;
const PRESSED = 0.5;

/** How far a held hand leans for all of the stick: a wrist goes no farther. */
const LEAN_RADIANS = { roll: 0.6, pitch: 0.45 } as const;
/** From idle to full reheat, for an arm that pushes the lever. */
const PUSH_METERS = 0.22;

const GUN_PULSE = { strength: 0.35, milliseconds: 40, everySeconds: 0.06 };
const HIT_PULSE = { strength: 1, milliseconds: 180 };
const LAUNCH_PULSE = { strength: 0.7, milliseconds: 90 };

type HeldAction = JetAction | "switchRadar" | "center" | "openMenu";

const PRESSES: readonly { side: Side; button: number; action: HeldAction }[] = [
  { side: "right", button: LOWER, action: "launch" },
  { side: "right", button: UPPER, action: "switchWeapon" },
  { side: "right", button: STICK, action: "center" },
  { side: "left", button: LOWER, action: "releaseDecoy" },
  { side: "left", button: TRIGGER, action: "releaseDecoy" },
  { side: "left", button: UPPER, action: "openMenu" },
  { side: "left", button: STICK, action: "toggleLimiter" },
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
  protected readonly _wasPressed = new Set<number>();
  protected readonly _turn = new Quaternion();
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
  track(frame: Pick<XRFrame, "getPose">, space: XRReferenceSpace): void {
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
    this._press();
  }

  /** @hot */
  read(demand: Demand, seconds: number): void {
    if (!isFlying()) return;

    const { left, right } = this._hands;

    demand.roll += tiltOf(right, AXES.across);
    demand.pitch += tiltOf(right, AXES.down);
    this._readLeftThumb(demand);
    this._holdStick(right, demand);
    this._holdLever(left);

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
    }

    const turn = this._turn.copy(hand.attitude).multiply(hand.heldAttitude);
    // Small angles: twice the vector part, the shorter way round
    const double = turn.w < 0 ? -2 : 2;

    demand.pitch += shapeStick((turn.x * double) / LEAN_RADIANS.pitch);
    demand.roll -= shapeStick((turn.z * double) / LEAN_RADIANS.roll);
  }

  /** @hot */
  protected _holdLever(hand: Hand): void {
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
    }

    lever.share = clampShare(
      hand.heldShare + (hand.heldAlong - hand.along) / PUSH_METERS,
    );
  }

  /** @hot */
  protected _press(): void {
    for (let index = 0; index < PRESSES.length; index += 1) {
      const { side, button, action } = PRESSES[index]!;

      if (pressOf(this._hands[side], button) <= PRESSED) {
        this._wasPressed.delete(index);
      } else if (!this._wasPressed.has(index)) {
        this._wasPressed.add(index);
        this._act(action);
      }
    }
  }

  protected _act(action: HeldAction): void {
    const { combat, onCenter, onMenu } = this._options;

    if (action === "center") onCenter();
    else if (action === "openMenu") onMenu();
    else if (isFlying()) {
      combat.act(action);
      if (action === "launch") {
        const { right } = this._hands;

        pulse(right, LAUNCH_PULSE.strength, LAUNCH_PULSE.milliseconds);
      }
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
