import { MathUtils } from "three";
import { create } from "zustand";
import type { StoreKind } from "../hardpoints";
import type { Gaze } from "./scope";
import { INFRARED_REACH_DEGREES } from "./tracks";

/** How far the radar's page, and the tactical one, show. */
export const SCALES_METERS = [20_000, 40_000, 80_000, 160_000] as const;
export const FIELDS_DEGREES = [60, 30, 10] as const;

const LOWEST_DEGREES = -25;
const HIGHEST_DEGREES = 45;
/** What is worth a look in a hangar: the desk, ahead and to the left. */
const FIRST_GAZE: Gaze = {
  bearingDegrees: -14,
  elevationDegrees: 0,
  fieldDegrees: 60,
};
/** The first moment of the recording: everyone is on their way. */
const FIRST_SECONDS = 20;

/** A place to go to, as it is from the jet. */
export type Steerpoint = { bearingDegrees: number; rangeMeters: number };

type SensorState = {
  scaleMeters: number;
  /** The track whose numbers are shown */
  selectedId: string | null;
  /** The one the radar stays on */
  lockedId: string | null;
  gaze: Gaze;
  isBlackHot: boolean;
  /** What the trigger would let go of, if the jet still has one */
  weapon: StoreKind | null;
  /** What was entered on the keypad, or marked */
  steerpoint: Steerpoint | null;
};

/** What the pilot has set of the sensors. */
export const useSensors = create<SensorState>()(() => ({
  scaleMeters: 80_000,
  selectedId: "01",
  lockedId: null,
  gaze: FIRST_GAZE,
  isBlackHot: false,
  weapon: null,
  steerpoint: null,
}));

const stepIn = <Step extends number>(
  steps: readonly Step[],
  now: number,
  by: 1 | -1,
): number => steps[steps.findIndex((step) => step === now) + by] ?? now;

export const changeScale = (by: 1 | -1): void =>
  useSensors.setState(({ scaleMeters }) => ({
    scaleMeters: stepIn(SCALES_METERS, scaleMeters, by),
  }));

/** Narrower each time, then wide again. */
export const changeField = (): void =>
  useSensors.setState(({ gaze }) => {
    const index = FIELDS_DEGREES.findIndex(
      (field) => field === gaze.fieldDegrees,
    );
    const fieldDegrees = FIELDS_DEGREES[(index + 1) % FIELDS_DEGREES.length]!;

    return { gaze: { ...gaze, fieldDegrees } };
  });

/** Points the infrared at a direction, as far as its ball turns. */
export const lookTo = (
  bearingDegrees: number,
  elevationDegrees: number,
): void =>
  useSensors.setState(({ gaze }) => ({
    gaze: {
      ...gaze,
      bearingDegrees: MathUtils.clamp(
        bearingDegrees,
        -INFRARED_REACH_DEGREES,
        INFRARED_REACH_DEGREES,
      ),
      elevationDegrees: MathUtils.clamp(
        elevationDegrees,
        LOWEST_DEGREES,
        HIGHEST_DEGREES,
      ),
    },
  }));

export const turnGaze = (rightDegrees: number, upDegrees: number): void => {
  const { bearingDegrees, elevationDegrees } = useSensors.getState().gaze;

  lookTo(bearingDegrees + rightDegrees, elevationDegrees + upDegrees);
};

export const lookAhead = (): void => lookTo(0, 0);

export const selectTrack = (selectedId: string | null): void =>
  useSensors.setState(({ lockedId }) => ({
    selectedId,
    lockedId: lockedId === selectedId ? lockedId : null,
  }));

export const lockTrack = (lockedId: string | null): void =>
  useSensors.setState({ lockedId });

/** Where the recording is. It only runs while a page that shows it is seen. */
export const recording = {
  seconds: FIRST_SECONDS,
  /** Goes on by some time. */
  play(seconds: number): void {
    this.seconds += seconds;
  },
};
