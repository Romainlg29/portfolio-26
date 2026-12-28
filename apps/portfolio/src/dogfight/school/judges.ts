import { MathUtils, Vector3 } from "three";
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

const UP = new Vector3(0, 1, 0);
const across = new Vector3();

/** The same for a turn to one side only. Whatever goes the other way does not count. */
export const turnTo =
  (side: "left" | "right", degrees: number, test: Test): JudgeMaker =>
  ({ heading }) => {
    const before = heading.clone();
    const wanted = MathUtils.degToRad(degrees);
    const sense = side === "left" ? 1 : -1;
    let turned = 0;

    return (moment) => {
      const isThisWay =
        across.crossVectors(before, moment.heading).y * sense > 0;

      if (isThisWay && test(moment)) turned += before.angleTo(moment.heading);
      before.copy(moment.heading);

      return Math.min(turned / wanted, 1);
    };
  };

/** Leans this far over, as a share of on edge, before it counts as a turn that way. */
const LEANS = 0.5;

/** Done once the jet has pulled to one side and then the other so many times. */
export const reverse =
  (times: number, load: number): JudgeMaker =>
  () => {
    let lean = 0;
    let reversed = 0;

    return ({ up, heading, loadFactor }) => {
      const side = across.crossVectors(heading, UP).dot(up);

      if (Math.abs(side) > LEANS && loadFactor >= load) {
        if (Math.sign(side) === -lean) reversed += 1;
        lean = Math.sign(side);
      }

      return Math.min(reversed / times, 1);
    };
  };

/** Done once the jet has rolled so far, counted only while it is so. */
export const rollBy =
  (degrees: number, test: Test): JudgeMaker =>
  ({ up }) => {
    const before = up.clone();
    const wanted = MathUtils.degToRad(degrees);
    let rolled = 0;

    return (moment) => {
      if (test(moment)) {
        // Only what goes about the nose: a pull tips the canopy as well
        across.crossVectors(before, moment.up);
        rolled += Math.abs(across.dot(moment.nose));
      }
      before.copy(moment.up);

      return Math.min(rolled / wanted, 1);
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

/** Whether the other jet is behind this one. */
export const isFoeBehind: Test = ({ hasFoe, toFoe, nose }) =>
  hasFoe && toFoe.dot(nose) < 0;

export const isFoeAhead =
  (meters: number): Test =>
  ({ hasFoe, toFoe, nose }) =>
    hasFoe && toFoe.length() < meters && toFoe.dot(nose) > 0;

/** Whether both have flown by each other, near enough to call it a merge. */
export const hasPassed =
  (meters: number): Test =>
  (moment) =>
    isFoeBehind(moment) && moment.toFoe.length() < meters;

/** Nobody behind has their nose on this jet. */
export const isShaken: Test = (moment) => {
  const { toFoe, foeVelocity } = moment;

  return (
    !isFoeBehind(moment) ||
    foeVelocity.angleTo(toFoe) < Math.PI - MathUtils.degToRad(35)
  );
};

/** So far over the other jet, or under it with less than nothing, and not far away. */
export const isOverFoe =
  (over: number, meters: number): Test =>
  ({ hasFoe, toFoe }) =>
    hasFoe &&
    toFoe.length() < meters &&
    (over > 0 ? -toFoe.y >= over : -toFoe.y <= over);

/** What is to be minded, a missile or the other jet, is so far off the way that is flown. */
export const isOffPath =
  (from: number, to: number): Test =>
  ({ toThreat, heading }) => {
    if (toThreat === null) return false;

    const off = MathUtils.radToDeg(
      across.copy(toThreat).setY(0).angleTo(heading),
    );

    return off >= from && off <= to;
  };

/** What has struck the other jet. One that is down counts for a whole burst. */
export const hitsOf = ({ tally }: Moment): number =>
  tally.hitsOnFoe + tally.downed * 3;
