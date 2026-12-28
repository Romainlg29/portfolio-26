import { create } from "zustand";
import type { Who } from "../combat/seats";
import type { FilmedJet } from "./roster";

export const SPEEDS = [0.25, 0.5, 1, 2, 4] as const;

export type Speed = (typeof SPEEDS)[number];
export type Followed = Who | "missile";
/**
 * Behind what is followed, on the line from it to the other, or where the
 * visitor's hand has the camera.
 */
export const SHOTS = ["chase", "cinematic", "orbit"] as const;

export type Shot = (typeof SHOTS)[number];

/** When a missile left, from the start of the flight, and whose it is. */
export type Launch = { missile: number; seconds: number; by: Who };

/** When something happened, for the bar, as shares of the flight. */
export type Marks = { launches: readonly number[]; hits: readonly number[] };

/** The flight that is shown. */
export type OpenFlight = {
  opponent: string;
  /** Everybody in it, the visitor first */
  jets: readonly FilmedJet[];
  hasFoe: boolean;
  hasMissiles: boolean;
  endSeconds: number;
  marks: Marks;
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
  shot: Shot;
};

/** The replay of a whole flight, as its controls have it. */
export const useFlightReplay = create<FlightReplayState>()(() => ({
  flight: null,
  loading: null,
  failed: null,
  watched: null,
  isPlaying: false,
  seconds: 0,
  speed: 1,
  followed: "own",
  missile: null,
  shot: "chase",
}));
