import {
  type Command,
  commandsOn,
  isModifierUsed,
  MENU_KEY,
  type Modifier,
  modifierOf,
  pressMade,
} from "./bindings";
import { canTakeMouse, isMouseTaken } from "./MouseLook";
import { takeKeys } from "./takeKeys";
import { turnOf } from "./turnOf";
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
  "putOutFire",
  "switchWeapon",
  "lock",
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

type WithModifiers = Pick<MouseEvent, "ctrlKey" | "altKey" | "shiftKey">;

const modifiersOf = ({
  ctrlKey,
  altKey,
  shiftKey,
}: WithModifiers): ReadonlySet<Modifier> => {
  const held = new Set<Modifier>();

  if (ctrlKey) held.add("Control");
  if (altKey) held.add("Alt");
  if (shiftKey) held.add("Shift");

  return held;
};

const isUsed = (modifier: Modifier): boolean =>
  isModifierUsed(useControls.getState().bindings, modifier);

/** A click on a menu is the menu's. */
const isOnPicture = ({ target }: Event): boolean =>
  target instanceof HTMLElement && target.closest(".picture") !== null;

/**
 * The keys, and the mouse's buttons and wheel over the picture, by what the
 * visitor has put on each. They are on or off, so each axis takes time to
 * travel.
 */
export class Keyboard implements InputDevice {
  /**
   * What is down, by its code, and the press it made as it went down: letting
   * go of Alt first does not end what Alt and a key do.
   */
  protected readonly _held = new Map<string, string>();
  protected _isControlDown = false;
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
    addEventListener("keyup", (event) => this._lift(event), { signal });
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
        if (this._isControlDown && isUsed("Control")) event.preventDefault();
      },
      { signal },
    );
    // A key let go of elsewhere never says so
    addEventListener("blur", () => this._letGoOfAll(), { signal });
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
    this._stopWheel("WheelUp", seconds);
    this._stopWheel("WheelDown", seconds);
  }

  release(): void {
    this._letGoOfAll();
    this._axes.pitch = 0;
    this._axes.roll = 0;
    this._axes.yaw = 0;
  }

  dispose(): void {
    this._listening.abort();
  }

  protected _letGoOfAll(): void {
    this._held.clear();
    this._wheel.WheelUp = 0;
    this._wheel.WheelDown = 0;
    this._isControlDown = false;
  }

  /** @hot */
  protected _stopWheel(way: keyof Wheel, seconds: number): void {
    if (this._wheel[way] === 0) return;

    this._wheel[way] = Math.max(this._wheel[way] - seconds, 0);
    if (this._wheel[way] === 0) this._held.delete(way);
  }

  protected _press(event: KeyboardEvent): void {
    const { code, repeat, target, ctrlKey, metaKey, altKey } = event;
    // Pressed with a modifier that is none of the pilot's, it is a shortcut
    const isForThePage =
      metaKey ||
      (ctrlKey && !isUsed("Control")) ||
      (altKey && !isUsed("Alt")) ||
      (target instanceof HTMLElement &&
        target.closest("input, button, a, select") !== null);

    if (isForThePage) return;

    const modifier = modifierOf(code);

    this._isControlDown = ctrlKey;
    // A Tab pressed just before the command key would take the keys elsewhere
    if (code === "Tab" && isMouseTaken()) event.preventDefault();
    // Alt alone would go to the browser's own menu
    if (modifier !== null && isUsed(modifier)) event.preventDefault();
    if (repeat) {
      if (this._held.has(code)) event.preventDefault();
    } else if (this._start(code, event)) event.preventDefault();
  }

  protected _lift(event: KeyboardEvent): void {
    const { code, ctrlKey } = event;

    this._isControlDown = ctrlKey;
    this._held.delete(code);
    // Alt let go of would go to the browser's own menu as well
    if (modifierOf(code) === "Alt" && isUsed("Alt")) event.preventDefault();
  }

  protected _click(event: MouseEvent): void {
    if (!isOnPicture(event)) return;

    // Some buttons would scroll, or go back a page
    event.preventDefault();
    // That also stops a click from doing what it always does for the keys
    takeKeys();
    // The click that gives the mouse to the picture does no more than that
    if (canTakeMouse() && !isMouseTaken()) return;
    if (event.button === 0 && this._isHandBusy()) return;

    this._start(`Mouse${event.button}`, event);
  }

  protected _letGo(button: number): void {
    this._held.delete(`Mouse${button}`);
  }

  protected _roll(event: WheelEvent): void {
    if (!isOnPicture(event)) return;

    const { deltaMode } = event;
    const turned = turnOf(event);
    const code = turned < 0 ? "WheelUp" : "WheelDown";
    const notch =
      deltaMode === WheelEvent.DOM_DELTA_PIXEL ? NOTCH_PIXELS : NOTCH_LINES;
    const before = this._wheel[code];

    event.preventDefault();
    if (turned === 0) return;

    this._wheel[code] = Math.min(
      before + (Math.abs(turned) / notch) * NOTCH_SECONDS,
      MOST_NOTCHES * NOTCH_SECONDS,
    );

    if (before === 0) this._start(code, event);
  }

  /** Does what a key, a button or the wheel is on. Returns whether it is. */
  protected _start(code: string, event: WithModifiers): boolean {
    const { bindings } = useControls.getState();

    if (code === MENU_KEY) {
      this._act("openMenu");

      return true;
    }

    const press = pressMade(bindings, code, modifiersOf(event));

    if (press === null) return false;

    this._held.set(code, press);
    for (const command of commandsOn(bindings, press)) {
      if (isAction(command)) this._act(command);
    }

    return true;
  }

  /** @hot */
  protected _isHeld(command: Command): boolean {
    const presses = useControls.getState().bindings[command];

    for (const press of this._held.values()) {
      if (presses.includes(press)) return true;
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
