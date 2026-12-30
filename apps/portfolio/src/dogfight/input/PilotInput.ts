import type { Controls } from "../flight/Rules";

/**
 * How an action is asked for: by a press, which turns on what is off and off
 * what is on, or for as long as something is held.
 */
export type Turn = "press" | "begin" | "end";

export type Act = (action: Action, turn: Turn) => void;

/** What a press does at once, and not for as long as it lasts. */
export type Action = JetAction | SeatKey | "openMenu";

/** What the jet does, or the pilot's head. */
export type JetAction =
  | "launch"
  | "releaseDecoy"
  | "releaseChaff"
  | "putOutFire"
  | "switchWeapon"
  | "lookAtFoe"
  | "lock"
  | "nextTarget"
  | "nearestTarget"
  | "centerLook"
  | "toggleLimiter"
  | "watchMissile";

/** What a key does by moving something in the cockpit. */
export const SEAT_KEYS = [
  "switchRadar",
  "toggleBrake",
  "toggleGear",
  "toggleMasterArm",
  "showPage1",
  "showPage2",
  "showPage3",
  "showPage4",
  "showPage5",
  "showPage6",
  "nextPage",
  "splitScreen",
  "nextPane",
  "nextSmallPage",
  "shorterRange",
  "longerRange",
  "eject",
  "seeThrough",
  "nightView",
  "thermalView",
  /** One button for both cameras, where there is none for each */
  "nextCamera",
  "helmetMarks",
] as const;

export type SeatKey = (typeof SEAT_KEYS)[number];

/** What every device has a share in: the stick, the lever and the head. */
export type Demand = {
  pitch: number;
  roll: number;
  yaw: number;
  /** How fast the lever is moved, from -1 to 1 */
  lever: number;
  isFiring: boolean;
  /** Where the head turns, from -1 to 1: right, and up */
  lookRight: number;
  lookUp: number;
  /** The eyes go to what is far */
  isZooming: boolean;
};

/** A way to fly: keys, a controller, or a screen that is touched. */
export type InputDevice = {
  /**
   * Adds what is asked for now.
   * @hot
   */
  read: (demand: Demand, seconds: number) => void;
  /** Lets go of everything */
  release: () => void;
  dispose: () => void;
};

/** What a lever does that moves with the thumb on it. */
type LeverSetting = { share: number | null };

export const FULL_THROTTLE = 1.1;
/** From idle to full reheat in 1.4 s, as fast as an arm moves it. */
const LEVER_RATE = 0.8;
/** Past dry thrust there is a stop: the lever waits there for this long. */
const DETENT = 1;
const DETENT_SECONDS = 0.25;
const FIRST_THROTTLE = 0.9;
const BURST_SECONDS = 0.5;
const PEDAL_SECONDS = 0.5;

const clamp = (value: number): number => Math.min(Math.max(value, -1), 1);

/**
 * All the devices as one pair of hands. Any of them can be used, or several,
 * without a word of which: a hand on a stick wins over one that is not.
 */
export class PilotInput {
  /** What the jet is told, sixty times a second */
  readonly controls: Controls = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttle: FIRST_THROTTLE,
    airbrake: 0,
    isFiring: false,
    isLimiterOff: false,
    switches: 0,
  };
  readonly demand: Demand = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    lever: 0,
    isFiring: false,
    lookRight: 0,
    lookUp: 0,
    isZooming: false,
  };
  /** Where a finger holds the lever, over whatever moves it */
  readonly lever: LeverSetting = { share: null };

  /**
   * What the one trigger there is lets go, for hands that have no other button
   * for it. Null has the gun and the missiles each on their own.
   */
  trigger: "gun" | "missile" | null = null;
  /** The master arm is off: nothing fires, whoever asks */
  isSafe = false;
  isBrakeOut = false;
  /** Where the stick and the pedals rest, by the trim knobs */
  readonly trim = { roll: 0, yaw: 0 };
  /** Who flies in the pilot's place: it sees what they ask for, and puts in its own */
  copilot: ((demand: Demand) => void) | null = null;

  protected _burstSeconds = 0;
  protected _pedal = 0;
  protected _pedalSeconds = 0;
  protected readonly _devices: Set<InputDevice>;
  protected _detentSeconds = 0;

  constructor(devices: readonly InputDevice[]) {
    this._devices = new Set(devices);
  }

  /**
   * Takes in one more device.
   * @returns How to do without it again
   */
  add(device: InputDevice): () => void {
    this._devices.add(device);

    return () => {
      this._devices.delete(device);
      device.dispose();
    };
  }

  /**
   * Reads every device, once a frame.
   * @hot
   */
  read(seconds: number): void {
    const { controls, demand } = this;

    demand.pitch = 0;
    demand.roll = 0;
    demand.yaw = 0;
    demand.lever = 0;
    demand.isFiring = false;
    demand.lookRight = 0;
    demand.lookUp = 0;
    demand.isZooming = false;
    for (const device of this._devices) device.read(demand, seconds);
    this.copilot?.(demand);

    // Who flies in the pilot's place minds no knob of theirs
    const trimmed = this.copilot ? 0 : 1;
    const pedal = this._pedalSeconds > 0 ? this._pedal : 0;

    controls.pitch = clamp(demand.pitch);
    controls.roll = clamp(demand.roll + this.trim.roll * trimmed);
    controls.yaw = clamp(demand.yaw + (this.trim.yaw + pedal) * trimmed);
    this._pedalSeconds = Math.max(this._pedalSeconds - seconds, 0);
    controls.isFiring =
      !this.isSafe && (demand.isFiring || this._burstSeconds > 0);
    this._burstSeconds = Math.max(this._burstSeconds - seconds, 0);
    this._moveLever(clamp(demand.lever), seconds);
    // Pulled against its stop, the lever asks for the brake
    const isPulledBack = demand.lever < 0 && controls.throttle === 0;

    controls.airbrake = this.isBrakeOut
      ? 1
      : isPulledBack
        ? -clamp(demand.lever)
        : 0;
  }

  /** Fires for a moment, as a press of the stick's own trigger does. */
  fireBurst(): void {
    this._burstSeconds = BURST_SECONDS;
  }

  /** Steps on a pedal for a moment, as a press on it does. */
  pushPedal(yaw: number): void {
    this._pedal = yaw;
    this._pedalSeconds = PEDAL_SECONDS;
  }

  /** Puts the lever where a hand has moved it, and leaves it there. */
  moveLever(throttle: number): void {
    this.lever.share = null;
    this.controls.throttle = Math.min(Math.max(throttle, 0), FULL_THROTTLE);
  }

  /** Takes the hands off, for a new fight or a page that is left. */
  release(): void {
    for (const device of this._devices) device.release();
    this.controls.throttle = FIRST_THROTTLE;
    this.controls.isLimiterOff = false;
    this.lever.share = null;
    this.isBrakeOut = false;
    this._burstSeconds = 0;
    this._pedalSeconds = 0;
  }

  dispose(): void {
    for (const device of this._devices) device.dispose();
  }

  /** @hot */
  protected _moveLever(rate: number, seconds: number): void {
    const { controls, lever } = this;

    if (lever.share !== null) {
      controls.throttle = lever.share * FULL_THROTTLE;

      return;
    }

    const before = controls.throttle;
    const after = before + rate * LEVER_RATE * seconds;

    if (before <= DETENT && after > DETENT) {
      this._detentSeconds += seconds;
      controls.throttle = this._detentSeconds < DETENT_SECONDS ? DETENT : after;
    } else {
      this._detentSeconds = 0;
      controls.throttle = Math.min(Math.max(after, 0), FULL_THROTTLE);
    }
  }
}
