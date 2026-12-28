import { MathUtils, type Vector3 } from "three";
import type { Moment } from "./Moment";

/**
 * Follows a move from its first frame on.
 * @returns How much of it is done, from 0 to 1
 */
export type Judge = (moment: Moment, seconds: number) => number;

/** Makes a new one as the move begins, from how the jet flies then. */
export type JudgeMaker = (moment: Moment) => Judge;

export type Test = (moment: Moment) => boolean;

/** How the jet flew as the move began, which others are measured by. */
type TestFrom = (start: Readonly<Start>) => Test;
type Start = { position: Vector3 };

/** Done as soon as something is so. */
export const once =
  (test: Test): JudgeMaker =>
  () =>
  (moment) =>
    test(moment) ? 1 : 0;

/** The same, for what depends on where the move began. */
export const onceFrom =
  (testFrom: TestFrom): JudgeMaker =>
  ({ position }) => {
    const test = testFrom({ position: position.clone() });

    return (moment) => (test(moment) ? 1 : 0);
  };

/** Done once something was so for long enough, with breaks or without. */
export const holdFor =
  (wanted: number, test: Test): JudgeMaker =>
  () => {
    let held = 0;

    return (moment, seconds) => {
      if (test(moment)) held += seconds;

      return Math.min(held / wanted, 1);
    };
  };

/** Done once the jet has turned so far, counted only while it is so. */
export const turnBy =
  (degrees: number, test: Test): JudgeMaker =>
  ({ heading }) => {
    const before = heading.clone();
    const wanted = MathUtils.degToRad(degrees);
    let turned = 0;

    return (moment) => {
      if (test(moment)) turned += before.angleTo(moment.heading);
      before.copy(moment.heading);

      return Math.min(turned / wanted, 1);
    };
  };

/** Done once something has happened so many times since the move began. */
export const count =
  (wanted: number, read: (moment: Moment) => number): JudgeMaker =>
  (start) => {
    const before = read(start);

    return (moment) => Math.min((read(moment) - before) / wanted, 1);
  };

/** Only the end of the fight itself says that it is done. */
export const untilWon: JudgeMaker = () => () => 0;

const STEEP = MathUtils.degToRad(55);
const LEVEL = MathUtils.degToRad(20);

export const isPulling =
  (load: number): Test =>
  ({ loadFactor }) =>
    loadFactor >= load;

export const climbsSteeply: Test = ({ climbRadians }) => climbRadians > STEEP;

export const divesSteeply: Test = ({ climbRadians }) => climbRadians < -STEEP;

export const isLevel: Test = ({ climbRadians, up }) =>
  Math.abs(climbRadians) < LEVEL && up.y > 0.7;

/** On its back, and flying about level. */
export const isInverted: Test = ({ climbRadians, up }) =>
  Math.abs(climbRadians) < MathUtils.degToRad(35) && up.y < -0.5;

/** Turned back up before it went down, so no half loop comes of it. */
export const isUprightAgain: Test = ({ climbRadians, up }) =>
  climbRadians > MathUtils.degToRad(-35) && up.y > 0;

/** Whether the nose is on the other jet, and that is so near. */
export const isOnFoe =
  (meters: number, degrees: number): Test =>
  ({ hasFoe, toFoe, nose }) =>
    hasFoe &&
    toFoe.length() < meters &&
    nose.angleTo(toFoe) < MathUtils.degToRad(degrees);
