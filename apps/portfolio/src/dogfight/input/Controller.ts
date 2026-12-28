import type { Action, Demand, InputDevice } from "./PilotInput";

/** The buttons of the browser's "standard" layout, by what they do. */
const FIRE = 0;
const ZOOM = 11;
const YAW = { left: 4, right: 5 } as const;
const LEVER = { less: 6, more: 7 } as const;
const ACTIONS: readonly { button: number; action: Action }[] = [
  { button: 1, action: "launch" },
  { button: 2, action: "releaseDecoy" },
  { button: 3, action: "lookAtFoe" },
  { button: 8, action: "toggleLimiter" },
  { button: 9, action: "openMenu" },
  { button: 10, action: "toggleBrake" },
  { button: 12, action: "switchWeapon" },
  { button: 13, action: "releaseChaff" },
  { button: 14, action: "nextPage" },
  { button: 15, action: "switchRadar" },
];
const AXES = { roll: 0, pitch: 1, lookRight: 2, lookUp: 3 } as const;

const DEAD_SHARE = 0.12;
/** Fine near the middle, and all of it at the rim. */
const CURVE = 1.6;
const PRESSED = 0.5;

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
  protected readonly _act: (action: Action) => void;
  protected readonly _wasPressed = new Set<number>();

  constructor(act: (action: Action) => void) {
    this._act = act;
  }

  /** @hot */
  read(demand: Demand): void {
    const pad = this._find();

    if (!pad) return;

    demand.roll += tiltOf(pad, AXES.roll);
    demand.pitch += tiltOf(pad, AXES.pitch);
    demand.yaw += pressOf(pad, YAW.right) - pressOf(pad, YAW.left);
    demand.lever += pressOf(pad, LEVER.more) - pressOf(pad, LEVER.less);
    demand.isFiring ||= pressOf(pad, FIRE) > PRESSED;
    demand.isZooming ||= pressOf(pad, ZOOM) > PRESSED;
    demand.lookRight += tiltOf(pad, AXES.lookRight);
    demand.lookUp -= tiltOf(pad, AXES.lookUp);
    this._pressKeys(pad);
  }

  release(): void {
    this._wasPressed.clear();
  }

  dispose(): void {
    this.release();
  }

  /** @hot */
  protected _pressKeys(pad: Gamepad): void {
    for (const { button, action } of ACTIONS) {
      const isPressed = pressOf(pad, button) > PRESSED;

      if (!isPressed) this._wasPressed.delete(button);
      else if (!this._wasPressed.has(button)) {
        this._wasPressed.add(button);
        this._act(action);
      }
    }
  }

  /** @hot */
  protected _find(): Gamepad | null {
    for (const pad of navigator.getGamepads()) {
      if (pad?.connected === true && pad.mapping === "standard") return pad;
    }

    return null;
  }
}
