import { type Command, commandOn, MENU_KEY } from "./bindings";
import { canTakeMouse, isMouseTaken } from "./MouseLook";
import {
  type Action,
  type Demand,
  type InputDevice,
  SEAT_KEYS,
} from "./PilotInput";
import { useControls } from "./useControls";

/** Shares of the stick's travel a second, as a key is pressed and let go. */
const PRESS_RATE = 3.5;
const RELEASE_RATE = 6;

/** How long a notch of the wheel holds what it is on. */
const NOTCH_SECONDS = 0.1;
const MOST_NOTCHES = 3;
/** What browsers call a notch, in pixels and in lines. */
const NOTCH_PIXELS = 100;
const NOTCH_LINES = 3;

/** What is done at once by a press. The other commands last as long as it. */
const ACTIONS: ReadonlySet<string> = new Set<Action>([
  "launch",
  "releaseDecoy",
  "releaseChaff",
  "switchWeapon",
  "lookAtFoe",
  "centerLook",
  "toggleLimiter",
  "watchMissile",
  "openMenu",
  ...SEAT_KEYS,
]);

const isAction = (command: Command): command is Command & Action =>
  ACTIONS.has(command);

const AXES = {
  pitch: { more: "pitchUp", less: "pitchDown" },
  roll: { more: "rollRight", less: "rollLeft" },
  yaw: { more: "yawRight", less: "yawLeft" },
  lever: { more: "throttleUp", less: "throttleDown" },
  lookRight: { more: "lookRight", less: "lookLeft" },
  lookUp: { more: "lookUp", less: "lookDown" },
} as const;

type AxisName = "pitch" | "roll" | "yaw";

/** Looked aside or up with a key, of as far as the head goes: a full turn is behind. */
const ASIDE_SHARE = 0.6;

type Wheel = { WheelUp: number; WheelDown: number };

/** A click on a menu is the menu's. */
const isOnPicture = ({ target }: Event): boolean =>
  target instanceof HTMLElement && target.closest(".picture") !== null;

/**
 * The keys, and the mouse's buttons and wheel over the picture, by what the
 * visitor has put on each. They are on or off, so each axis takes time to
 * travel.
 */
export class Keyboard implements InputDevice {
  protected readonly _held = new Set<string>();
  /** For how long each way of the wheel still holds, seconds */
  protected readonly _wheel: Wheel = { WheelUp: 0, WheelDown: 0 };
  protected readonly _axes: Record<AxisName, number> = {
    pitch: 0,
    roll: 0,
    yaw: 0,
  };
  protected readonly _act: (action: Action) => void;
  protected readonly _isHandBusy: () => boolean;
  protected readonly _listening = new AbortController();

  /** @param isHandBusy Whether a click has just taken something in the cockpit */
  constructor(
    act: (action: Action) => void,
    isHandBusy: () => boolean = () => false,
  ) {
    const { signal } = this._listening;

    this._act = act;
    this._isHandBusy = isHandBusy;
    addEventListener("keydown", (event) => this._press(event), { signal });
    addEventListener("keyup", ({ code }) => this._held.delete(code), {
      signal,
    });
    addEventListener("mousedown", (event) => this._click(event), { signal });
    addEventListener("mouseup", ({ button }) => this._letGo(button), {
      signal,
    });
    addEventListener("wheel", (event) => this._roll(event), {
      signal,
      passive: false,
    });
    // Ctrl and W close the page, and no page may stop that: it asks first
    addEventListener(
      "beforeunload",
      (event) => {
        if (this._isHolding("Control", "")) event.preventDefault();
      },
      { signal },
    );
    // A key let go of elsewhere never says so
    addEventListener("blur", () => this._held.clear(), { signal });
  }

  /** @hot */
  read(demand: Demand, seconds: number): void {
    demand.pitch += this._travel("pitch", seconds);
    demand.roll += this._travel("roll", seconds);
    demand.yaw += this._travel("yaw", seconds);
    demand.lever += this._sideOf("lever");
    demand.isFiring ||= this._isHeld("fire");
    demand.isZooming ||= this._isHeld("zoomIn");
    demand.lookUp += this._sideOf("lookUp") * ASIDE_SHARE;
    demand.lookRight += this._isHeld("lookBehind")
      ? 1
      : this._sideOf("lookRight") * ASIDE_SHARE;
    this._wheel.WheelUp = Math.max(this._wheel.WheelUp - seconds, 0);
    this._wheel.WheelDown = Math.max(this._wheel.WheelDown - seconds, 0);
  }

  release(): void {
    this._held.clear();
    this._wheel.WheelUp = 0;
    this._wheel.WheelDown = 0;
    this._axes.pitch = 0;
    this._axes.roll = 0;
    this._axes.yaw = 0;
  }

  dispose(): void {
    this._listening.abort();
  }

  protected _press(event: KeyboardEvent): void {
    const { code, repeat, target, ctrlKey, metaKey, altKey } = event;
    const isForThePage =
      metaKey ||
      (ctrlKey && !this._isHolding("Control", code)) ||
      (altKey && !this._isHolding("Alt", code)) ||
      (target instanceof HTMLElement &&
        target.closest("input, button, a, select") !== null);

    if (isForThePage) return;

    const command = this._commandOn(code);

    if (command === null) return;

    event.preventDefault();
    if (repeat) return;

    this._held.add(code);
    this._start(command);
  }

  /**
   * Whether a modifier is down as a key of the pilot's: what is pressed with it
   * is then no shortcut.
   */
  protected _isHolding(modifier: "Control" | "Alt", pressed: string): boolean {
    return (
      pressed.startsWith(modifier) ||
      this._held.has(`${modifier}Left`) ||
      this._held.has(`${modifier}Right`)
    );
  }

  protected _click(event: MouseEvent): void {
    if (!isOnPicture(event)) return;

    const code = `Mouse${event.button}`;
    const command = this._commandOn(code);

    // Some buttons would scroll, or go back a page
    event.preventDefault();
    // The click that gives the mouse to the picture does no more than that
    if (canTakeMouse() && !isMouseTaken()) return;
    if (event.button === 0 && this._isHandBusy()) return;

    this._held.add(code);
    if (command) this._start(command);
  }

  protected _letGo(button: number): void {
    this._held.delete(`Mouse${button}`);
  }

  protected _roll(event: WheelEvent): void {
    if (!isOnPicture(event)) return;

    const { deltaY, deltaMode } = event;
    const code = deltaY < 0 ? "WheelUp" : "WheelDown";
    const notch =
      deltaMode === WheelEvent.DOM_DELTA_PIXEL ? NOTCH_PIXELS : NOTCH_LINES;
    const before = this._wheel[code];

    event.preventDefault();
    if (deltaY === 0) return;

    this._wheel[code] = Math.min(
      before + (Math.abs(deltaY) / notch) * NOTCH_SECONDS,
      MOST_NOTCHES * NOTCH_SECONDS,
    );

    const command = this._commandOn(code);

    if (before === 0 && command) this._start(command);
  }

  protected _commandOn(code: string): Command | null {
    return code === MENU_KEY
      ? "openMenu"
      : commandOn(useControls.getState().bindings, code);
  }

  protected _start(command: Command): void {
    if (isAction(command)) this._act(command);
  }

  /** @hot */
  protected _isHeld(command: Command): boolean {
    for (const code of useControls.getState().bindings[command]) {
      if (this._held.has(code)) return true;
      if (code === "WheelUp" && this._wheel.WheelUp > 0) return true;
      if (code === "WheelDown" && this._wheel.WheelDown > 0) return true;
    }

    return false;
  }

  /** @hot */
  protected _sideOf(name: keyof typeof AXES): number {
    const { more, less } = AXES[name];

    return Number(this._isHeld(more)) - Number(this._isHeld(less));
  }

  /** @hot */
  protected _travel(name: AxisName, seconds: number): number {
    const goal = this._sideOf(name);
    const now = this._axes[name];
    // The other way is let go of first, at once as fast
    const rate = goal === 0 || goal * now < 0 ? RELEASE_RATE : PRESS_RATE;
    const most = rate * seconds;
    const next = now + Math.min(Math.max(goal - now, -most), most);

    this._axes[name] = next;

    return next;
  }
}
