import { Vector3 } from "three";
import { create } from "zustand";

const KEY = "headset-seat";
/** One press moves the seat by as much. */
const STEP_METERS = 0.03;

/** Where the head is in the jet before anyone moves the seat, in its frame. */
export const SEAT_EYE = new Vector3(0, 1, -3.74);

/** How far the wearer has moved the seat from there. */
type SeatPlace = { aheadMeters: number; upMeters: number };

/** As far as the head keeps clear of the screens, the canopy and the headrest. */
const LIMITS = {
  aheadMeters: { least: -0.18, most: 0.3 },
  upMeters: { least: -0.15, most: 0.12 },
} as const satisfies Record<keyof SeatPlace, unknown>;

const MOVES = {
  closer: { axis: "aheadMeters", steps: 1 },
  farther: { axis: "aheadMeters", steps: -1 },
  higher: { axis: "upMeters", steps: 1 },
  lower: { axis: "upMeters", steps: -1 },
} as const satisfies Record<string, { axis: keyof SeatPlace; steps: number }>;

export type SeatMove = keyof typeof MOVES;

const within = (axis: keyof SeatPlace, meters: unknown): number => {
  const { least, most } = LIMITS[axis];

  return typeof meters === "number" && Number.isFinite(meters)
    ? Math.min(Math.max(meters, least), most)
    : 0;
};

/** Reads what was kept of a visit before, which anything may have written. */
export const parseSeat = (text: string | null): SeatPlace => {
  try {
    const saved: unknown = JSON.parse(text ?? "null");
    const { aheadMeters, upMeters } = (saved ?? {}) as Partial<SeatPlace>;

    return {
      aheadMeters: within("aheadMeters", aheadMeters),
      upMeters: within("upMeters", upMeters),
    };
  } catch {
    return { aheadMeters: 0, upMeters: 0 };
  }
};

const readSaved = (): SeatPlace => {
  try {
    return parseSeat(localStorage.getItem(KEY));
  } catch {
    return parseSeat(null);
  }
};

/** The seat as a headset's wearer set it, in the hangar and in a fight alike. */
export const useSeatPlace = create<SeatPlace>()(readSaved);

useSeatPlace.subscribe((place) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(place));
  } catch {
    // Kept for this page only
  }
});

/** Moves the seat by a step, as far as it goes. */
export const moveSeat = (move: SeatMove): void => {
  const { axis, steps } = MOVES[move];
  const meters = useSeatPlace.getState()[axis] + steps * STEP_METERS;

  useSeatPlace.setState({ [axis]: within(axis, meters) });
};

/**
 * Writes how far the seat is moved, in the jet's frame.
 * @hot
 */
export const seatOffset = (into: Vector3): Vector3 => {
  const { aheadMeters, upMeters } = useSeatPlace.getState();

  return into.set(0, upMeters, -aheadMeters);
};
