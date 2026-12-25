import type { Action, Demand, InputDevice } from "./PilotInput";

/** Shares of the stick's travel a second, as a key is pressed and let go. */
const PRESS_RATE = 3.5;
const RELEASE_RATE = 6;

/**
 * Keys by where they are, not by what is on them: WASD is ZQSD on a French
 * keyboard. The stick's own way up: down pulls.
 */
const AXES = {
  pitch: { more: ["KeyS", "ArrowDown"], less: ["KeyW", "ArrowUp"] },
  roll: { more: ["KeyD", "ArrowRight"], less: ["KeyA", "ArrowLeft"] },
  yaw: { more: ["KeyE"], less: ["KeyQ"] },
} as const;
const LEVER = { more: ["ShiftLeft", "KeyR"], less: ["KeyF"] } as const;
const FIRE = ["Space"] as const;

const ACTIONS: ReadonlyMap<string, Action> = new Map([
  ["Enter", "launch"],
  ["KeyC", "launch"],
  ["KeyX", "releaseDecoy"],
  ["KeyZ", "switchWeapon"],
  ["KeyV", "lookAtFoe"],
  ["Escape", "openMenu"],
]);

const OWN_KEYS: ReadonlySet<string> = new Set([
  ...Object.values(AXES).flatMap(({ more, less }) => [...more, ...less]),
  ...LEVER.more,
  ...LEVER.less,
  ...FIRE,
  ...ACTIONS.keys(),
]);

type AxisName = keyof typeof AXES;
type Keys = { more: readonly string[]; less: readonly string[] };

/** The keyboard. Its keys are on or off, so each axis takes time to travel. */
export class Keyboard implements InputDevice {
  protected readonly _held = new Set<string>();
  protected readonly _axes: Record<AxisName, number> = {
    pitch: 0,
    roll: 0,
    yaw: 0,
  };
  protected readonly _act: (action: Action) => void;
  protected readonly _listening = new AbortController();

  constructor(act: (action: Action) => void) {
    const { signal } = this._listening;

    this._act = act;
    addEventListener("keydown", (event) => this._press(event), { signal });
    addEventListener("keyup", ({ code }) => this._held.delete(code), {
      signal,
    });
    // A key let go of elsewhere never says so
    addEventListener("blur", () => this._held.clear(), { signal });
  }

  /** @hot */
  read(demand: Demand, seconds: number): void {
    demand.pitch += this._travel("pitch", seconds);
    demand.roll += this._travel("roll", seconds);
    demand.yaw += this._travel("yaw", seconds);
    demand.lever += this._sideOf(LEVER);
    demand.isFiring ||= this._isHeld(FIRE);
  }

  release(): void {
    this._held.clear();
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
      ctrlKey ||
      metaKey ||
      altKey ||
      (target instanceof HTMLElement &&
        target.closest("input, button, a, select") !== null);

    if (isForThePage || !OWN_KEYS.has(code)) return;

    event.preventDefault();
    if (repeat) return;

    this._held.add(code);

    const action = ACTIONS.get(code);

    if (action) this._act(action);
  }

  /** @hot */
  protected _isHeld(codes: readonly string[]): boolean {
    for (const code of codes) if (this._held.has(code)) return true;

    return false;
  }

  /** @hot */
  protected _sideOf({ more, less }: Keys): number {
    return Number(this._isHeld(more)) - Number(this._isHeld(less));
  }

  /** @hot */
  protected _travel(name: AxisName, seconds: number): number {
    const goal = this._sideOf(AXES[name]);
    const now = this._axes[name];
    // The other way is let go of first, at once as fast
    const rate = goal === 0 || goal * now < 0 ? RELEASE_RATE : PRESS_RATE;
    const most = rate * seconds;
    const next = now + Math.min(Math.max(goal - now, -most), most);

    this._axes[name] = next;

    return next;
  }
}
