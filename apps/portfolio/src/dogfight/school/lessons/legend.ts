import { MathUtils } from "three";
import type { Moment } from "../Moment";
import {
  count,
  hasPassed,
  hitsOf,
  isLevel,
  isOnFoe,
  once,
  type Test,
  untilWon,
} from "../judges";
import { ARMED, CLEAN, readLoad, type FlownLesson } from "../flownLesson";

/** So far off the way that it flies, in degrees. */
const standsAt =
  (degrees: number): Test =>
  ({ angleOfAttackRadians }) =>
    angleOfAttackRadians >= MathUtils.degToRad(degrees);

/** The air holds it again. */
const isFlyingAgain: Test = (moment) =>
  isLevel(moment) &&
  moment.speed > 95 &&
  moment.angleOfAttackRadians < MathUtils.degToRad(20);

const readAngle = ({ angleOfAttackRadians, speed }: Moment): string =>
  `${Math.round(MathUtils.radToDeg(angleOfAttackRadians))} DEG   ${Math.round(speed * 1.943_84)} KT`;

export const legend = {
  cobra: {
    setting: { type: "playground", drill: "free" },
    loadout: CLEAN,
    reading: readAngle,
    goals: [
      {
        title: "Limiter off",
        parSeconds: 8,
        moves: [
          {
            cue: "LIMITER OFF",
            how: "{limiter}. The jet lets you do anything now",
            judge: once(({ isLimiterOff }) => isLimiterOff),
          },
        ],
      },
      {
        title: "Cobra",
        parSeconds: 35,
        moves: [
          {
            cue: "STAND IT ON ITS TAIL",
            how: "Level, not too fast, then all at once: {pull}",
            judge: once(standsAt(60)),
          },
          {
            cue: "NOSE DOWN",
            how: "Let go, {push}, and light the afterburner: {faster}",
            judge: once(isFlyingAgain),
          },
        ],
      },
      {
        title: "Past the vertical",
        parSeconds: 40,
        moves: [
          {
            cue: "ONCE MORE, HARDER",
            how: "Past ninety degrees: {pull}, and hold it",
            judge: once(standsAt(90)),
          },
          {
            cue: "SAVE IT",
            how: "{push}, {faster}, and wait for the wings to bite",
            judge: once(isFlyingAgain),
          },
        ],
      },
    ],
  },
  canyon: {
    setting: { type: "playground", drill: "free" },
    loadout: CLEAN,
    goals: [
      {
        title: "Go down",
        parSeconds: 45,
        moves: [
          {
            cue: "GET DOWN LOW",
            how: "Within 2,000 feet of the ground, and stay alive",
            judge: once(({ metersOverGround }) => metersOverGround < 610),
          },
        ],
      },
      {
        title: "Low gates",
        parSeconds: 50,
        moves: [
          {
            cue: "FOLLOW THE GROUND",
            how: "The rings hug the hills. Look one ahead",
            judge: {
              radiusMeters: 150,
              lowestMeters: 330,
              hugsGround: true,
              steps: [
                { ahead: 2600, right: 0, up: 0 },
                { ahead: 1800, right: 200, up: 0 },
                { ahead: 1800, right: 400, up: 0 },
                { ahead: 1800, right: -200, up: 0 },
                { ahead: 1800, right: -400, up: 0 },
              ],
            },
          },
        ],
      },
      {
        title: "Lower still",
        parSeconds: 60,
        moves: [
          {
            cue: "LOWER",
            how: "Half as high. Ease off before you are too low",
            judge: {
              radiusMeters: 120,
              lowestMeters: 210,
              hugsGround: true,
              steps: [
                { ahead: 2600, right: 200, up: 0 },
                { ahead: 1700, right: 400, up: 0 },
                { ahead: 1700, right: -300, up: 0 },
                { ahead: 1700, right: -500, up: 0 },
                { ahead: 1700, right: 300, up: 0 },
                { ahead: 1700, right: 400, up: 0 },
              ],
            },
          },
        ],
      },
    ],
  },
  "guns-only": {
    setting: { type: "playground", drill: "duel" },
    loadout: CLEAN,
    reading: readLoad,
    goals: [
      {
        title: "The merge",
        parSeconds: 24,
        moves: [
          {
            cue: "MEET IT HEAD-ON",
            how: "An ace, and nobody has a missile",
            judge: once(hasPassed(1500)),
          },
        ],
      },
      {
        title: "Get behind it",
        parSeconds: 70,
        moves: [
          {
            cue: "NOSE ON IT",
            how: "One circle or two, yo-yos, scissors. You know them all",
            judge: once(isOnFoe(1200, 12)),
          },
        ],
      },
      {
        title: "First blood",
        parSeconds: 50,
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "Short bursts: {gun}",
            judge: count(3, hitsOf),
          },
        ],
      },
      {
        title: "Splash one",
        parSeconds: 80,
        moves: [
          {
            cue: "FINISH IT",
            how: "{gun}. Do not let it off",
            judge: count(1, ({ tally }) => tally.downed),
          },
        ],
      },
    ],
  },
  "final-exam": {
    setting: { type: "train", skill: "ai" },
    loadout: ARMED,
    goals: [
      {
        title: "Checkride",
        parSeconds: 180,
        moves: [
          {
            cue: "BRING IT DOWN",
            how: "It taught itself to fly. Show it who is the legend",
            judge: untilWon,
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, FlownLesson>>;
