import type { StoreKind } from "../hardpoints";
import type { JetSystems } from "./jetSwitches";
import type { Emitter, Sighting, Track } from "../sensors";

/** How the jet flies, as its instruments read it. */
export type Flown = {
  /** Nose up, and right wing down */
  pitchDegrees: number;
  bankDegrees: number;
  /** Clockwise from north, 0 to 360 */
  headingDegrees: number;
  metersPerSecond: number;
  altitudeMeters: number;
};

/** What the jet has left to use. */
export type Arms = {
  /** By hardpoint, as `readLoad` reads it: a rack is emptied one by one */
  stores: Readonly<Record<string, string>>;
  weapon: StoreKind;
  rounds: number;
  flares: number;
  chaff: number;
  /** How far the seeker is to its lock, 0 to 1 */
  lockShare: number;
  isBayOpen: boolean;
};

/** Off is silent: it is not heard, and finds nothing. */
export type RadarMode = "off" | "search" | "track" | "broken";

/** What the pilot's helmet can be set to show: each is on or off. */
export type HelmetSetting =
  | "helmetMarks"
  | "seeThrough"
  | "nightView"
  | "thermalView";

/** What a hand in the cockpit has the jet, or the helmet, do. */
export type SeatAction =
  | "launch"
  | "fire"
  | "nextWeapon"
  | "releaseFlares"
  | "releaseChaff"
  | "putOutFire"
  | "switchRadar"
  | "toggleLimiter"
  | "giveUp"
  | HelmetSetting;

/** One light of the caution panel: a warning asks for something at once. */
export type FlightCaution = Readonly<{
  word: string;
  level: "warning" | "caution";
}>;

/** What a picture of the jet has apart. */
export type JetPart =
  | "nose"
  | "body"
  | "leftWing"
  | "rightWing"
  | "leftRudder"
  | "rightRudder"
  | "leftEngine"
  | "rightEngine";

/** Weak still does some of its work, and lost none: it stopped or is not there. */
export type Condition = "whole" | "weak" | "lost" | "burning";

export type JetCondition = Readonly<Record<JetPart, Condition>>;

/** An airfield as a map has it: from the jet, its nose at 0. */
export type SeenAirfield = Readonly<{
  name: string;
  bearingDegrees: number;
  rangeMeters: number;
  /** The way that its runway lies, from the jet's nose */
  runwayDegrees: number;
}>;

/**
 * What the cockpit is told while it flies. Whoever flies the jet gives it: the
 * cockpit knows nothing of the fight it is in.
 */
export type FlyingSeat = {
  readFlown: () => Readonly<Flown>;
  /** What the sensors have now, the nearest first */
  readTracks: () => readonly Track[];
  /** What is known by its direction only */
  readSightings: () => readonly Sighting[];
  /** The radars that the jet hears */
  readEmitters: () => readonly Emitter[];
  /** The track the radar stays on */
  readLockedId: () => string | null;
  /** The track of the jet that the pilot goes for */
  readTargetId: () => string | null;
  /** Goes for a track, if it is a jet that can be gone for */
  goFor: (trackId: string) => void;
  /** How far off the nose the radar sees, each way */
  readRadarReach: () => number;
  /** How far it sees, metres. 0 where that is not known */
  readRadarRange: () => number;
  readArms: () => Readonly<Arms>;
  readRadar: () => RadarMode;
  act: (action: SeatAction) => void;
  /** Which of the helmet's views are on */
  readHelmet: () => Readonly<Record<HelmetSetting, boolean>>;
  /** Moves the lever to a share of dry thrust, reheat past 1 */
  moveLever: (throttle: number) => void;
  /** Lets the weapons go, or holds them all */
  arm: (isArmed: boolean) => void;
  /**
   * Puts the air brake out, or back in.
   * @returns Whether it is out now
   */
  toggleBrake: () => boolean;
  readIsBrakeOut: () => boolean;
  readFuelKilograms: () => number;
  /** What it took off with, which fills the gauge */
  readFullFuelKilograms: () => number;
  /** Whether the stick may take the wings past the angle they stall at */
  readIsLimiterOff: () => boolean;
  /** The seconds left to turn back into the fight, or null inside of it */
  readSecondsToTurnBack: () => number | null;
  /** What the sensors aboard warn of, the most urgent first */
  readCautions: () => readonly FlightCaution[];
  /** How each part of the jet is */
  readCondition: () => JetCondition;
  /** What the switches have come to */
  readSystems: () => Readonly<JetSystems>;
  /** Tells the jet how the switches stand, as `switchesThrown` has them */
  throwSwitches: (thrown: number) => void;
  /** Moves the neutral of the stick and of the pedals */
  trim: (neutral: { roll: number; yaw: number }) => void;
  /** Steps on a pedal for a moment, -1 for the left one */
  pushPedal: (yaw: number) => void;
  /** Has the autopilot keep to heading and height, or lets go */
  holdCourse: (isHeld: boolean) => void;
  readIsCourseHeld: () => boolean;
  /** Whether its wheels are on the ground */
  readIsOnRunway: () => boolean;
  /** Where it could land */
  readAirfields: () => readonly SeenAirfield[];
};

/** Nose up two degrees, as the jet stands on its gear. */
const PARKED: Flown = {
  pitchDegrees: 2,
  bankDegrees: 0,
  headingDegrees: 0,
  metersPerSecond: 0,
  altitudeMeters: 0,
};

let seat: FlyingSeat | null = null;

/** The seat of a jet that flies, or null for the one in its hangar. */
export const flyingSeat = (): FlyingSeat | null => seat;

/** @returns How to leave it, back to the parked jet */
export const takeSeat = (taken: FlyingSeat): (() => void) => {
  seat = taken;

  return () => {
    if (seat === taken) seat = null;
  };
};

export const readFlown = (): Readonly<Flown> => seat?.readFlown() ?? PARKED;
