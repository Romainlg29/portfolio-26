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
            line: "M62",
            cue: "LIMITER OFF",
            how: "{limiter}. The jet lets you do anything now",
          },
        ],
      },
      {
        title: "Cobra",
        moves: [
          {
            line: "M63",
            cue: "STAND IT ON ITS TAIL",
            how: "Level, not too fast, then all at once: {pull}",
          },
          {
            line: "M64",
            cue: "NOSE DOWN",
            how: "Let go, {push}, and light the afterburner: {faster}",
          },
        ],
      },
      {
        title: "Past the vertical",
        moves: [
          {
            line: "M65",
            cue: "ONCE MORE, HARDER",
            how: "Past ninety degrees: {pull}, and hold it",
          },
          {
            line: "M66",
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
            line: "M67",
            cue: "GET DOWN LOW",
            how: "Within 2,000 feet of the ground, and stay alive",
          },
        ],
      },
      {
        title: "Low gates",
        moves: [
          {
            line: "M68",
            cue: "FOLLOW THE GROUND",
            how: "The rings hug the hills. Look one ahead",
          },
        ],
      },
      {
        title: "Lower still",
        moves: [
          {
            line: "M69",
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
            line: "M70",
            cue: "MEET IT HEAD-ON",
            how: "An ace, and nobody has a missile",
          },
        ],
      },
      {
        title: "Get behind it",
        moves: [
          {
            line: "M71",
            cue: "NOSE ON IT",
            how: "One circle or two, yo-yos, scissors. You know them all",
          },
        ],
      },
      {
        title: "First blood",
        moves: [
          {
            line: "M72",
            cue: "NOSE ON THE RING, FIRE",
            how: "Short bursts: {gun}",
          },
        ],
      },
      {
        title: "Splash one",
        moves: [
          {
            line: "M73",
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
            line: "M74",
            cue: "BRING IT DOWN",
            how: "It taught itself to fly. Show it who is the legend",
          },
        ],
      },
    ],
  },
} as const satisfies Readonly<Record<string, TaughtLesson>>;
