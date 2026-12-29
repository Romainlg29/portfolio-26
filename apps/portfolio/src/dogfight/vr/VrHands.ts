import type { Combat } from "../combat/Combat";
import { isFlying } from "../combat/useDogfight";
import { nextCamera, toggleHelmet } from "../hud/useHelmet";
import type { HelmetSetting } from "@/jet/cockpit/seat";
import { BUTTONS, isDown, pulse } from "@/headset/gamepad";
import {
  type GrippingHands,
  type HandSide,
  SeatGrips,
} from "@/headset/SeatGrips";
import {
  type JetAction,
  type Demand,
  FULL_THROTTLE,
  type InputDevice,
} from "../input/PilotInput";

const GUN_PULSE = { strength: 0.35, milliseconds: 40, everySeconds: 0.06 };
const HIT_PULSE = { strength: 1, milliseconds: 180 };
const LAUNCH_PULSE = { strength: 0.7, milliseconds: 90 };
const CHOICE_PULSE = { strength: 0.5, milliseconds: 30 };

/** Held so long, a button does its other thing. */
const HELD_MILLISECONDS = 450;
const UP = -1;
/**
 * A hand that closes on its lever pulls the trigger a little with it. What is
 * pulled this soon after counts for nothing, until it is pulled again.
 */
const SETTLES_MILLISECONDS = 250;
/** A frame that came late moves no lever farther than this. */
const LONGEST_SECONDS = 0.1;

type HeldAction =
  | JetAction
  | HelmetSetting
  | "switchRadar"
  | "toggleBrake"
  | "nextCamera"
  | "openMenu"
  | "togglePlay"
  | "fire"
  | "nextArm"
  | "showMissile";

/**
 * A button that does a second thing when it is held does its first as it is let
 * go of, but the one that cannot wait.
 */
type Press = {
  side: HandSide;
  button: number;
  /** Whether that hand has its lever, or has not. Left out, either will do */
  isHolding?: boolean;
  action: HeldAction;
  held?: HeldAction;
  isAtOnce?: boolean;
};

const { trigger, stick, lower, upper } = BUTTONS;

/**
 * What the buttons do. As on the real stick and throttle, what fights is only
 * there for a hand that holds them. One that does not is free for the cockpit:
 * its trigger is the pointer's own (`HandPair`).
 */
const PRESSES: readonly Press[] = [
  { side: "right", button: trigger, isHolding: true, action: "fire" },
  {
    side: "right",
    button: lower,
    isHolding: true,
    action: "nextArm",
    held: "showMissile",
  },
  {
    side: "right",
    button: upper,
    isHolding: true,
    action: "lock",
    held: "nextTarget",
  },
  { side: "right", button: upper, isHolding: false, action: "openMenu" },
  { side: "right", button: lower, isHolding: false, action: "togglePlay" },
  { side: "right", button: stick, action: "centerLook", held: "nextCamera" },
  {
    side: "left",
    button: trigger,
    isHolding: true,
    action: "releaseDecoy",
    held: "releaseChaff",
    isAtOnce: true,
  },
  {
    side: "left",
    button: lower,
    isHolding: true,
    action: "toggleBrake",
    held: "toggleLimiter",
  },
  {
    side: "left",
    button: upper,
    isHolding: true,
    action: "switchRadar",
    held: "seeThrough",
  },
  { side: "left", button: upper, isHolding: false, action: "openMenu" },
  { side: "left", button: lower, isHolding: false, action: "togglePlay" },
  { side: "left", button: stick, action: "centerLook", held: "helmetMarks" },
];

/** What the trigger can be set to, in the order that A goes through them. */
const ARMS = ["gun", "aam_long_range", "aam_short_range"] as const;

export type VrHandsOptions = {
  combat: Pick<
    Combat,
    "input" | "act" | "onEvent" | "isGunFiring" | "isGunsOnly" | "view"
  >;
  onCenter: () => void;
  onMenu: () => void;
  /** Has a replay wait, or go on */
  onPlay: () => void;
  /** Shows the missile that was launched last */
  onShowMissile: () => void;
};

/**
 * A headset's two controllers as stick and throttle: whoever squeezes a grip has
 * the stick in that hand, or the lever, and its buttons with it. The thumbs fly
 * without.
 */
export class VrHands implements InputDevice {
  protected readonly _options: VrHandsOptions;
  protected readonly _grips = new SeatGrips();
  protected _hands: GrippingHands | null = null;
  /** By its place in the list: since when it is down, or `UP` */
  protected readonly _since = new Float64Array(PRESSES.length).fill(UP);
  /** And whether it was down long enough to do its other thing */
  protected readonly _wasHeld: boolean[] = PRESSES.map(() => false);
  /** Whether its button was down in the frame before, whatever that did */
  protected readonly _wasDown: boolean[] = PRESSES.map(() => true);
  protected readonly _stopFeeling: () => void;
  /** Since when each hand has its lever */
  protected readonly _heldSince = { left: UP, right: UP };
  protected _isGunHeld = false;
  protected _hadLever = false;
  protected _untilPulse = 0;
  protected _last = 0;

  constructor(options: VrHandsOptions) {
    this._options = options;
    options.combat.input.trigger = "gun";
    this._stopFeeling = options.combat.onEvent((event, { side }) => {
      if (event.type !== "hit" || event.on !== side) return;

      this._pulse("left", HIT_PULSE);
      this._pulse("right", HIT_PULSE);
    });
  }

  /** Whether a hand has its lever, and points at nothing meanwhile. */
  isHolding(side: HandSide): boolean {
    return this._grips.isHolding(side);
  }

  /**
   * Takes in what the hands do, once a frame.
   * @hot
   */
  track(hands: GrippingHands, milliseconds: number): void {
    const { controls } = this._options.combat.input;
    const seconds = Math.min(
      LONGEST_SECONDS,
      (milliseconds - this._last) / 1000,
    );

    this._last = milliseconds;
    this._hands = hands;
    if (isFlying()) {
      this._grips.track(hands, controls.throttle / FULL_THROTTLE, seconds);
      this._moveLever();
    } else this.release();
    if (!this._grips.isHolding("right")) this._isGunHeld = false;
    this._noteHold("left", milliseconds);
    this._noteHold("right", milliseconds);
    this._press(milliseconds);
  }

  /** @hot */
  read(demand: Demand, seconds: number): void {
    if (!isFlying()) return;

    const { pose, leverRate } = this._grips;

    demand.roll += pose.roll;
    demand.pitch += pose.pitch;
    demand.yaw += pose.yaw;
    demand.lever += leverRate;
    demand.isFiring ||= this._isGunHeld;
    this._feelGun(seconds);
  }

  release(): void {
    this._grips.release();
    this._moveLever();
    this._isGunHeld = false;
  }

  dispose(): void {
    this.release();
    this._options.combat.input.trigger = null;
    this._stopFeeling();
  }

  /** @hot */
  protected _noteHold(side: HandSide, milliseconds: number): void {
    const { _heldSince: since } = this;

    if (!this._grips.isHolding(side)) since[side] = UP;
    else if (since[side] === UP) since[side] = milliseconds;
  }

  /** Whether a trigger is only pulled with the hand that closes. */
  protected _isSettling(
    { side, button }: Press,
    milliseconds: number,
  ): boolean {
    const since = this._heldSince[side];

    return (
      button === trigger &&
      since !== UP &&
      milliseconds - since < SETTLES_MILLISECONDS
    );
  }

  /** The lever follows the hand that holds it. Where it is let go it stays. */
  protected _moveLever(): void {
    const { lever } = this._options.combat.input;
    const { leverShare } = this._grips;

    if (leverShare !== null) lever.share = leverShare;
    else if (this._hadLever) lever.share = null;
    this._hadLever = leverShare !== null;
  }

  protected _pulse(
    side: HandSide,
    { strength, milliseconds }: { strength: number; milliseconds: number },
  ): void {
    pulse(this._hands?.[side].source ?? null, strength, milliseconds);
  }

  /** @hot */
  protected _press(milliseconds: number): void {
    for (let index = 0; index < PRESSES.length; index += 1) {
      const press = PRESSES[index]!;
      const source = this._hands?.[press.side].source ?? null;
      const isPressed = isDown(source, press.button);

      // A controller that drops out has let go of nothing: no tap
      if (!source) this._since[index] = UP;
      else if (this._since[index] !== UP) {
        if (isPressed) this._stayDown(index, press, milliseconds);
        else this._up(index, press);
      } else if (isPressed && this._wasDown[index] === false) {
        this._down(index, press, milliseconds);
      }
      this._wasDown[index] = isPressed || !source;
    }
  }

  /** What went down for one thing does no other as the hand takes its lever. */
  protected _down(index: number, press: Press, milliseconds: number): void {
    const { side, action, held, isHolding, isAtOnce } = press;

    if (isHolding !== undefined && isHolding !== this._grips.isHolding(side)) {
      return;
    }
    if (this._isSettling(press, milliseconds)) return;

    this._since[index] = milliseconds;
    this._wasHeld[index] = false;
    if (held === undefined || isAtOnce === true) this._act(action);
  }

  /** @hot */
  protected _stayDown(
    index: number,
    { side, held }: Press,
    milliseconds: number,
  ): void {
    // While the menu is up there is nothing to hold for
    if (
      held === undefined ||
      this._wasHeld[index] === true ||
      milliseconds - this._since[index]! < HELD_MILLISECONDS ||
      !isFlying()
    ) {
      return;
    }

    this._wasHeld[index] = true;
    this._act(held);
    this._pulse(side, CHOICE_PULSE);
  }

  protected _up(index: number, { action, held, isAtOnce }: Press): void {
    const isTap = held !== undefined && isAtOnce !== true;

    this._since[index] = UP;
    if (action === "fire") this._isGunHeld = false;
    if (isTap && this._wasHeld[index] !== true) this._act(action);
  }

  protected _act(action: HeldAction): void {
    const { onCenter, onMenu, onPlay } = this._options;

    if (action === "openMenu") onMenu();
    else if (action === "togglePlay") onPlay();
    // It centres the view from the menu too
    else if (action === "centerLook") onCenter();
    else if (isFlying()) this._fly(action);
  }

  /** What only a jet that flies is asked. */
  protected _fly(
    action: Exclude<HeldAction, "openMenu" | "centerLook" | "togglePlay">,
  ): void {
    const { combat, onShowMissile } = this._options;
    const { input } = combat;

    if (action === "fire") this._fire();
    else if (action === "nextArm") this._chooseNextArm();
    else if (action === "showMissile") onShowMissile();
    else if (action === "toggleBrake") input.isBrakeOut = !input.isBrakeOut;
    else if (action === "nextCamera") toggleHelmet(nextCamera());
    else if (
      action === "seeThrough" ||
      action === "nightView" ||
      action === "thermalView" ||
      action === "helmetMarks"
    ) {
      toggleHelmet(action);
    } else combat.act(action);
  }

  /** The trigger has what was chosen go: rounds as long as it is held. */
  protected _fire(): void {
    const { combat } = this._options;

    if (combat.input.trigger === "gun") {
      this._isGunHeld = true;

      return;
    }

    combat.act("launch");
    this._pulse("right", LAUNCH_PULSE);
  }

  /** The gun, the missile led by radar, and the one led by heat, in turn. */
  protected _chooseNextArm(): void {
    const { combat } = this._options;

    if (combat.isGunsOnly) return;

    const weapon = combat.view?.you.weapon ?? "aam_short_range";
    const chosen = combat.input.trigger === "gun" ? "gun" : weapon;
    const next = ARMS[(ARMS.indexOf(chosen) + 1) % ARMS.length]!;

    combat.input.trigger = next === "gun" ? "gun" : "missile";
    if (next !== "gun" && next !== weapon) combat.act("switchWeapon");
    this._pulse("right", CHOICE_PULSE);
  }

  /** @hot */
  protected _feelGun(seconds: number): void {
    this._untilPulse -= seconds;
    if (!this._options.combat.isGunFiring || this._untilPulse > 0) return;

    this._untilPulse = GUN_PULSE.everySeconds;
    this._pulse("right", GUN_PULSE);
  }
}
