import { MathUtils } from "three";
import type { Moment } from "../Moment";
import { readLoad, type TaughtLesson } from "../flownLesson";

const readAngle = ({ angleOfAttackRadians, speed }: Moment): string =>
  `${Math.round(MathUtils.radToDeg(angleOfAttackRadians))} DEG   ${Math.round(speed * 1.943_84)} KT`;

export const legend = {
  cobra: {
    reading: readAngle,
    goals: [
      {
        title: "Limiter off",
        moves: [
          {
            cue: "LIMITER OFF",
            how: "{limiter}. The jet lets you do anything now",
          },
        ],
      },
      {
        title: "Cobra",
        moves: [
          {
            cue: "STAND IT ON ITS TAIL",
            how: "Level, not too fast, then all at once: {pull}",
          },
          {
            cue: "NOSE DOWN",
            how: "Let go, {push}, and light the afterburner: {faster}",
          },
        ],
      },
      {
        title: "Past the vertical",
        moves: [
          {
            cue: "ONCE MORE, HARDER",
            how: "Past ninety degrees: {pull}, and hold it",
          },
          {
            cue: "SAVE IT",
            how: "{push}, {faster}, and wait for the wings to bite",
          },
        ],
      },
    ],
  },
  canyon: {
    goals: [
      {
        title: "Go down",
        moves: [
          {
            cue: "GET DOWN LOW",
            how: "Within 2,000 feet of the ground, and stay alive",
          },
        ],
      },
      {
        title: "Low gates",
        moves: [
          {
            cue: "FOLLOW THE GROUND",
            how: "The rings hug the hills. Look one ahead",
          },
        ],
      },
      {
        title: "Lower still",
        moves: [
          {
            cue: "LOWER",
            how: "Half as high. Ease off before you are too low",
          },
        ],
      },
    ],
  },
  "guns-only": {
    reading: readLoad,
    goals: [
      {
        title: "The merge",
        moves: [
          {
            cue: "MEET IT HEAD-ON",
            how: "An ace, and nobody has a missile",
          },
        ],
      },
      {
        title: "Get behind it",
        moves: [
          {
            cue: "NOSE ON IT",
            how: "One circle or two, yo-yos, scissors. You know them all",
          },
        ],
      },
      {
        title: "First blood",
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "Short bursts: {gun}",
          },
        ],
      },
      {
        title: "Splash one",
        moves: [
          {
            cue: "FINISH IT",
            how: "{gun}. Do not let it off",
          },
        ],
      },
    ],
  },
  "final-exam": {
    goals: [
      {
        title: "Checkride",
        moves: [
          {
            cue: "BRING IT DOWN",
            how: "It taught itself to fly. Show it who is the legend",
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, TaughtLesson>>;
