import type { Combat } from "../combat/Combat";
import { isFlying } from "../combat/useDogfight";
import { nextCamera, toggleHelmet } from "../hud/useHelmet";
import type { ScreenCursor } from "@/headset/ScreenCursor";
import { ButtonEar } from "@/headset/ButtonEar";
import { BUTTONS, HELD_MILLISECONDS, isDown, pulse } from "@/headset/gamepad";
import {
  type GrippingHands,
  type HandSide,
  SeatGrips,
} from "@/headset/SeatGrips";
import {
  type Demand,
  FULL_THROTTLE,
  type InputDevice,
} from "../input/PilotInput";
import { press as pressControl } from "@/jet/cockpit/actions";
import { useControls } from "../input/useControls";
import {
  partOf,
  sideOf,
  type WornAction,
  type WornButton,
  wornButtons,
  wornSides,
  type WornWay,
} from "../input/wornBindings";

const GUN_PULSE = { strength: 0.35, milliseconds: 40, everySeconds: 0.06 };
const HIT_PULSE = { strength: 1, milliseconds: 180 };
const LAUNCH_PULSE = { strength: 0.7, milliseconds: 90 };
const CHOICE_PULSE = { strength: 0.5, milliseconds: 30 };

const UP = -1;
/**
 * A hand that closes on its lever pulls the trigger a little with it. What is
 * pulled this soon after counts for nothing, until it is pulled again.
 */
const SETTLES_MILLISECONDS = 250;
/** A frame that came late moves no lever farther than this. */
const LONGEST_SECONDS = 0.1;

type HeldAction = WornAction | "togglePlay";

const MENU = ["openMenu"] as const;
const PLAY = ["togglePlay"] as const;

/** A button, and what it does. */
type Press = {
  side: HandSide;
  button: number;
  /** Whether that hand has its lever, or has not. Left out, either will do */
  isHolding?: boolean;
  /** Always the same, or by what the pilot put on that button */
  does: "openMenu" | "togglePlay" | WornButton;
};

const { trigger } = BUTTONS;

/**
 * As on the real stick and throttle, what fights is only there for a hand that
 * holds them. One that does not is free for the cockpit: its trigger is the
 * pointer's own (`HandPair`), and its other buttons are never changed, so there is
 * always a way to the menu.
 */
const PRESSES: readonly Press[] = [
  ...wornButtons.map((does): Press => {
    const part = partOf(does);

    return {
      side: sideOf(does),
      button: BUTTONS[part],
      ...(part === "stick" ? {} : { isHolding: true }),
      does,
    };
  }),
  ...wornSides.flatMap((side): readonly Press[] => [
    { side, button: BUTTONS.upper, isHolding: false, does: "openMenu" },
    { side, button: BUTTONS.lower, isHolding: false, does: "togglePlay" },
  ]),
];

/** What cannot wait to see whether its button is held. */
const AT_ONCE: ReadonlySet<HeldAction> = new Set([
  "fire",
  "releaseDecoy",
  "releaseChaff",
]);

const deedsOf = ({ does }: Press, way: WornWay): readonly HeldAction[] => {
  if (does === "openMenu") return MENU;
  if (does === "togglePlay") return PLAY;

  return useControls.getState().worn[does][way];
};

/**
 * A button that does a second thing when it is held does its first as it is let
 * go of, but for one that cannot wait.
 */
const waits = (press: Press, action: HeldAction): boolean =>
  deedsOf(press, "held").length > 0 && !AT_ONCE.has(action);

/** What the trigger can be set to, in the order that a button goes through them. */
const ARMS = ["gun", "aam_long_range", "aam_short_range"] as const;

export type VrHandsOptions = {
  combat: Pick<
    Combat,
    | "input"
    | "act"
    | "onEvent"
    | "tears"
    | "isGunFiring"
    | "isGunsOnly"
    | "view"
  >;
  /** What the thumb on the throttle moves over the wide screen */
  cursor: Pick<ScreenCursor, "follow" | "press" | "point">;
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
 * without. What each button does is the pilot's to choose (`wornBindings`).
 */
export class VrHands implements InputDevice {
  protected readonly _options: VrHandsOptions;
  protected readonly _grips = new SeatGrips();
  /** Has the buttons while the menu asks for one */
  protected readonly _ear = new ButtonEar();
  protected _hands: GrippingHands | null = null;
  /** By its place in the list: since when it is down, or `UP` */
  protected readonly _since = new Float64Array(PRESSES.length).fill(UP);
  /** And whether it was down long enough to do its other thing */
  protected readonly _wasHeld: boolean[] = PRESSES.map(() => false);
  /** Whether its button was down in the frame before, whatever that did */
  protected readonly _wasDown: boolean[] = PRESSES.map(() => true);
  protected readonly _stops: readonly (() => void)[];
  /** Since when each hand has its lever */
  protected readonly _heldSince = { left: UP, right: UP };
  /** The button that has the gun fire now */
  protected _gun: Press | null = null;
  /** The hand that last let something go: it is the one that feels it */
  protected _firedBy: HandSide = "right";
  protected _hadLever = false;
  protected _untilPulse = 0;
  protected _last = 0;

  constructor(options: VrHandsOptions) {
    this._options = options;
    options.combat.input.trigger = "gun";
    const feelBlow = () => {
      this._pulse("left", HIT_PULSE);
      this._pulse("right", HIT_PULSE);
    };

    this._stops = [
      options.combat.onEvent((event, { side }) => {
        if (event.type === "hit" && event.on === side) feelBlow();
      }),
      options.combat.tears.onTear(feelBlow),
    ];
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
      this._grips.track(hands, controls.throttle / FULL_THROTTLE);
      this._moveLever();
    } else this.release();
    this._options.cursor.follow(this._grips.push, seconds);
    if (this._gun && !this._isFor(this._gun)) this._gun = null;
    this._noteHold("left", milliseconds);
    this._noteHold("right", milliseconds);
    if (this._ear.listen(hands, milliseconds)) this._letBe();
    else this._press(milliseconds);
  }

  /** @hot */
  read(demand: Demand, seconds: number): void {
    if (!isFlying()) return;

    const { pose, leverRate } = this._grips;

    demand.roll += pose.roll;
    demand.pitch += pose.pitch;
    demand.yaw += pose.yaw;
    demand.lever += leverRate;
    demand.isFiring ||= this._gun !== null;
    this._feelGun(seconds);
  }

  release(): void {
    this._grips.release();
    this._moveLever();
    this._gun = null;
  }

  dispose(): void {
    this.release();
    this._options.combat.input.trigger = null;
    for (const stop of this._stops) stop();
  }

  /** @hot */
  protected _noteHold(side: HandSide, milliseconds: number): void {
    const { _heldSince: since } = this;

    if (!this._grips.isHolding(side)) since[side] = UP;
    else if (since[side] === UP) since[side] = milliseconds;
  }

  /** Whether a button does its thing for that hand as it is: gripping, or not. */
  protected _isFor({ side, isHolding }: Press): boolean {
    return isHolding === undefined || isHolding === this._grips.isHolding(side);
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

  /** What is down now does nothing here, until it is pressed again. @hot */
  protected _letBe(): void {
    this._since.fill(UP);
    this._wasDown.fill(true);
    this._gun = null;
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
    if (!this._isFor(press) || this._isSettling(press, milliseconds)) return;

    this._since[index] = milliseconds;
    this._wasHeld[index] = false;
    for (const action of deedsOf(press, "tap")) {
      if (!waits(press, action)) this._act(action, press);
    }
  }

  /** @hot */
  protected _stayDown(index: number, press: Press, milliseconds: number): void {
    const deeds = deedsOf(press, "held");

    // While the menu is up there is nothing to hold for
    if (
      deeds.length === 0 ||
      this._wasHeld[index] === true ||
      milliseconds - this._since[index]! < HELD_MILLISECONDS ||
      !isFlying()
    ) {
      return;
    }

    this._wasHeld[index] = true;
    for (const action of deeds) this._act(action, press);
    this._pulse(press.side, CHOICE_PULSE);
  }

  protected _up(index: number, press: Press): void {
    this._since[index] = UP;
    if (this._gun === press) this._gun = null;
    if (this._wasHeld[index] === true) return;

    for (const action of deedsOf(press, "tap")) {
      if (waits(press, action)) this._act(action, press);
    }
  }

  protected _act(action: HeldAction, press: Press): void {
    const { onCenter, onMenu, onPlay } = this._options;

    if (action === "openMenu") onMenu();
    else if (action === "togglePlay") onPlay();
    // It centres the view from the menu too
    else if (action === "centerLook") onCenter();
    else if (action === "pickOnScreen") this._pick(press);
    else if (isFlying()) this._fly(action, press);
  }

  /** Without a hand on the throttle there is no cursor: it centres the view then. */
  protected _pick({ side }: Press): void {
    const { cursor, onCenter } = this._options;

    if (!cursor.point) onCenter();
    else if (cursor.press()) this._pulse(side, CHOICE_PULSE);
  }

  /** What only a jet that flies is asked. */
  protected _fly(
    action: Exclude<
      HeldAction,
      "openMenu" | "centerLook" | "togglePlay" | "pickOnScreen"
    >,
    press: Press,
  ): void {
    const { combat, onShowMissile } = this._options;
    const { input } = combat;

    if (action === "fire") this._fire(press);
    else if (action === "launch") this._launch(press);
    else if (action === "nextArm") this._chooseNextArm(press);
    else if (action === "showMissile") onShowMissile();
    else if (action === "toggleBrake") input.isBrakeOut = !input.isBrakeOut;
    else if (action === "toggleGear") pressControl("gear");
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
  protected _fire(press: Press): void {
    if (this._options.combat.input.trigger !== "gun") {
      this._launch(press);

      return;
    }

    this._gun = press;
    this._firedBy = press.side;
  }

  protected _launch({ side }: Press): void {
    this._options.combat.act("launch");
    this._pulse(side, LAUNCH_PULSE);
  }

  /** The gun, the missile led by radar, and the one led by heat, in turn. */
  protected _chooseNextArm({ side }: Press): void {
    const { combat } = this._options;

    if (combat.isGunsOnly) return;

    const weapon = combat.view?.you.weapon ?? "aam_short_range";
    const chosen = combat.input.trigger === "gun" ? "gun" : weapon;
    const next = ARMS[(ARMS.indexOf(chosen) + 1) % ARMS.length]!;

    combat.input.trigger = next === "gun" ? "gun" : "missile";
    if (next !== "gun" && next !== weapon) combat.act("switchWeapon");
    this._pulse(side, CHOICE_PULSE);
  }

  /** @hot */
  protected _feelGun(seconds: number): void {
    this._untilPulse -= seconds;
    if (!this._options.combat.isGunFiring || this._untilPulse > 0) return;

    this._untilPulse = GUN_PULSE.everySeconds;
    this._pulse(this._firedBy, GUN_PULSE);
  }
}
