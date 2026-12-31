import { create } from "zustand";
import type { Who } from "../combat/seats";
import type { Sky } from "../net/messages";
import type { FlightMoment } from "./flightMoments";
import type { FilmedJet } from "./roster";

export const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4, 8] as const;

export type Speed = (typeof SPEEDS)[number];
export type Followed = Who | "missile";

/** The ways that a camera can film, in the order that a key goes through them. */
export const ANGLES = [
  /** Behind what is followed */
  "chase",
  /** On the line from it to the other */
  "cinematic",
  /** Where the visitor's hand has it, round what is followed */
  "orbit",
  /** On the jet itself: over its tail, and before its nose */
  "tail",
  "nose",
  /** Beside the way, as the jet comes by */
  "flyby",
  /** From so high that every jet is in the picture */
  "above",
  /** Flown about by the visitor */
  "free",
] as const;

export type Angle = (typeof ANGLES)[number];

/** The director goes from one angle to the next by itself. */
export const SHOTS = ["auto", ...ANGLES] as const;

export type Shot = (typeof SHOTS)[number];

/** By the visitor's bare eyes, or as a helmet's cameras have it. */
export const SIGHTS = ["eyes", "night", "thermal"] as const;

export type Sight = (typeof SIGHTS)[number];

/** When a missile left, from the start of the flight, and whose it is. */
export type Launch = { missile: number; seconds: number; by: Who };

/** A part of the flight, in seconds from its start. */
export type Section = { fromSeconds: number; untilSeconds: number };

/** The flight that is shown. */
export type OpenFlight = {
  opponent: string;
  /** Whose it is, or nobody for the visitor's own */
  pilot?: string;
  /** Everybody in it, the visitor first */
  jets: readonly FilmedJet[];
  hasMissiles: boolean;
  endSeconds: number;
  /** All that happened in it, in its order */
  moments: readonly FlightMoment[];
};

type FlightReplayState = {
  /** Null while no flight is shown */
  flight: OpenFlight | null;
  /** The keys of the one that is being fetched, and of one that cannot be shown */
  loading: string | null;
  failed: string | null;
  /** And of the last one that was shown, to come back to it */
  watched: string | null;
  isPlaying: boolean;
  /** Told a few times a second */
  seconds: number;
  speed: Speed;
  followed: Followed;
  /** Which missile, while one is followed */
  missile: number | null;
  /** All that are in the air just now, in the order of their launches */
  airborne: readonly number[];
  shot: Shot;
  /** The one that is filmed from now: with the director, its choice */
  angle: Angle;
  /** How much nearer the lens brings all, whatever the camera */
  lens: number;
  /** What is shown over and over, and is made a clip of */
  section: Section | null;
  sight: Sight;
  /** In place of the sky it was flown in, or null for that */
  sky: Sky | null;
  /** Whether its ways, heights and speeds are all known */
  isSurveyed: boolean;
};

const NONE: readonly number[] = [];

/** How each flight is shown at first. */
export const AS_OPENED = {
  loading: null,
  failed: null,
  isPlaying: true,
  seconds: 0,
  speed: 1,
  followed: "own",
  missile: null,
  airborne: NONE,
  shot: "chase",
  angle: "chase",
  lens: 1,
  section: null,
  sight: "eyes",
  sky: null,
  isSurveyed: false,
} as const satisfies Partial<FlightReplayState>;

/** The replay of a whole flight, as its controls have it. */
export const useFlightReplay = create<FlightReplayState>()(() => ({
  ...AS_OPENED,
  flight: null,
  watched: null,
  isPlaying: false,
}));
