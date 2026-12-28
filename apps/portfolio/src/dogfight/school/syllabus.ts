import type { LessonId } from "@/deck/lessons";
import { presets } from "@/jet/hardpoints";
import type { Drill, Loadout, Skill, Sky } from "../net/messages";
import type { GatePlan } from "./GateCourse";
import {
  climbsSteeply,
  count,
  divesSteeply,
  holdFor,
  isInverted,
  isLevel,
  isOnFoe,
  isPulling,
  isUprightAgain,
  type JudgeMaker,
  once,
  onceFrom,
  type Test,
  turnBy,
  untilWon,
} from "./judges";
import type { Moment } from "./Moment";

/** One thing to do with the jet, told as an instructor in the back seat would. */
export type Move = {
  /** As short as a shout */
  cue: string;
  /** How it is done. `{pull}` becomes the key or the stick for it */
  how: string;
  /** What says that it is done, or the rings that it goes through */
  judge: JudgeMaker | GatePlan;
  /** What says that the figure is spoilt, and starts again from its first move */
  isSpoilt?: Test;
};

/** A few moves that count as one, against the clock. */
export type Goal = {
  title: string;
  /** Within this it is perfect */
  parSeconds: number;
  moves: readonly Move[];
};

/** What there is in the air: a target, or a bot that fights back. */
export type Setting =
  | { type: "playground"; drill: Drill }
  | { type: "train"; skill: Skill };

export type FlownLesson = {
  setting: Setting;
  sky?: Sky;
  loadout: Loadout;
  goals: readonly Goal[];
  /** Beside the points, what is worth keeping an eye on */
  reading?: (moment: Moment) => string;
};

const CLEAN: Loadout = { assignment: {}, arePylonsFitted: false };
const ARMED: Loadout = {
  assignment: presets.find(({ id }) => id === "air")!
    .assignment as Loadout["assignment"],
  arePylonsFitted: false,
};

const readLoad = ({ loadFactor, stamina }: Moment): string =>
  `${loadFactor.toFixed(1)} G   STAMINA ${Math.round(Math.max(stamina, 0) * 100)}%`;

const readHeight = ({ position, speed }: Moment): string =>
  `${Math.round(speed * 1.943_84)} KT   ${Math.round(position.y * 3.280_84).toLocaleString("en")} FT`;

/** Well past dry thrust: the afterburner is lit. */
const FULL_POWER = 1.05;

/** How each lesson is flown. What the menu says of it is in `deck/lessons.ts`. */
export const syllabus: Readonly<Record<LessonId, FlownLesson>> = {
  gates: {
    setting: { type: "playground", drill: "free" },
    loadout: CLEAN,
    goals: [
      {
        title: "Full power",
        parSeconds: 6,
        moves: [
          {
            cue: "LIGHT THE AFTERBURNER",
            how: "{faster}, as far as it goes",
            judge: once(({ throttle }) => throttle >= FULL_POWER),
          },
        ],
      },
      {
        title: "Easy gates",
        parSeconds: 40,
        moves: [
          {
            cue: "FLY THROUGH THE RINGS",
            how: "Roll towards the ring: {roll}. Then pull: {pull}",
            judge: {
              radiusMeters: 170,
              lowestMeters: 700,
              steps: [
                { ahead: 1900, right: 0, up: 0 },
                { ahead: 1700, right: 350, up: 80 },
                { ahead: 1700, right: 500, up: 120 },
                { ahead: 1700, right: -100, up: 0 },
                { ahead: 1700, right: -700, up: -150 },
              ],
            },
          },
        ],
      },
      {
        title: "Tight gates",
        parSeconds: 42,
        moves: [
          {
            cue: "NOW THE SMALL ONES",
            how: "Pull early. The jet follows its nose a moment later",
            judge: {
              radiusMeters: 110,
              lowestMeters: 600,
              steps: [
                { ahead: 1800, right: 300, up: 0 },
                { ahead: 1300, right: 700, up: 250 },
                { ahead: 1300, right: -200, up: 400 },
                { ahead: 1300, right: -800, up: 0 },
                { ahead: 1300, right: -300, up: -450 },
                { ahead: 1300, right: 600, up: -300 },
              ],
            },
          },
        ],
      },
    ],
  },
  "hard-turn": {
    setting: { type: "playground", drill: "free" },
    loadout: CLEAN,
    reading: readLoad,
    goals: [
      {
        title: "Half a turn",
        parSeconds: 20,
        moves: [
          {
            cue: "ROLL ON EDGE",
            how: "{roll}, until the horizon stands upright",
            judge: once(({ up }) => Math.abs(up.y) < 0.4),
          },
          {
            cue: "PULL",
            how: "{pull}, and keep four g on until you face back",
            judge: turnBy(170, isPulling(4)),
          },
        ],
      },
      {
        title: "Seven g",
        parSeconds: 9,
        moves: [
          {
            cue: "PULL HARDER",
            how: "Full power, stick all the way: {pull}",
            judge: holdFor(4, isPulling(7)),
          },
        ],
      },
      {
        title: "Breathe",
        parSeconds: 14,
        moves: [
          {
            cue: "EASE OFF",
            how: "Let go of the stick. A tired pilot pulls less and less",
            judge: once(
              ({ stamina, loadFactor }) => stamina >= 0.85 && loadFactor < 3,
            ),
          },
        ],
      },
      {
        title: "Full circle",
        parSeconds: 30,
        moves: [
          {
            cue: "ALL THE WAY ROUND",
            how: "Hold five to six g: fast, and you do not tire",
            judge: turnBy(350, isPulling(4.5)),
          },
        ],
      },
    ],
  },
  "over-the-top": {
    setting: { type: "playground", drill: "free" },
    loadout: CLEAN,
    reading: readHeight,
    goals: [
      {
        title: "Loop",
        parSeconds: 34,
        moves: [
          {
            cue: "FULL POWER, PULL UP",
            how: "{faster}, wings level, then {pull}",
            judge: once(climbsSteeply),
          },
          {
            cue: "OVER THE TOP",
            how: "Keep pulling: {pull}. The sky comes round to the ground",
            judge: once(isInverted),
            isSpoilt: isLevel,
          },
          {
            cue: "LET IT FALL THROUGH",
            how: "Go on pulling. Height turns into speed",
            judge: once(divesSteeply),
            isSpoilt: isLevel,
          },
          {
            cue: "LEVEL OUT",
            how: "Pull until the horizon is back, then let go",
            judge: once(isLevel),
          },
        ],
      },
      {
        title: "Immelmann",
        parSeconds: 26,
        moves: [
          {
            cue: "PULL UP AGAIN",
            how: "Half a loop this time: {pull}",
            judge: once(climbsSteeply),
          },
          {
            cue: "TO THE TOP",
            how: "Pull until you hang on your back, then stop",
            judge: once(isInverted),
            isSpoilt: isLevel,
          },
          {
            cue: "ROLL UPRIGHT",
            how: "{roll}. You turned round, and you are higher",
            // Whoever pulls on instead has flown a loop, and lost the height
            judge: onceFrom(
              ({ position }) =>
                (moment) =>
                  isLevel(moment) && moment.position.y > position.y - 400,
            ),
            isSpoilt: divesSteeply,
          },
        ],
      },
      {
        title: "Split S",
        parSeconds: 26,
        moves: [
          {
            cue: "ROLL ON YOUR BACK",
            how: "{roll}, half way round",
            judge: once(isInverted),
          },
          {
            cue: "PULL DOWN",
            how: "{pull}, through the vertical. Ease the throttle",
            judge: once(divesSteeply),
            isSpoilt: isUprightAgain,
          },
          {
            cue: "LEVEL OUT",
            how: "Pull until the horizon is back. You gave height for speed",
            judge: once(isLevel),
          },
        ],
      },
    ],
  },
  "gun-pass": {
    setting: { type: "playground", drill: "drones" },
    loadout: CLEAN,
    goals: [
      {
        title: "Close in",
        parSeconds: 32,
        moves: [
          {
            cue: "CATCH THE DRONE",
            how: "Follow the box or its arrow. {faster}",
            judge: once(({ hasFoe, toFoe }) => hasFoe && toFoe.length() < 1300),
          },
          {
            cue: "GET BEHIND IT",
            how: "Nose on the box. Match its speed: {slower}",
            judge: holdFor(1.5, isOnFoe(1400, 14)),
          },
        ],
      },
      {
        title: "First hits",
        parSeconds: 25,
        moves: [
          {
            cue: "NOSE ON THE RING, FIRE",
            how: "The ring is where it will be. {gun}, in short bursts",
            judge: count(3, ({ tally }) => tally.hitsOnFoe + tally.downed * 3),
          },
        ],
      },
      {
        title: "Splash one",
        parSeconds: 30,
        moves: [
          {
            cue: "FINISH IT",
            how: "Stay behind it, keep the ring on it: {gun}",
            judge: once(({ tally }) => tally.downed >= 1),
          },
        ],
      },
      {
        title: "Splash two",
        parSeconds: 60,
        moves: [
          {
            cue: "ANOTHER ONE",
            how: "The next drone comes in ahead of you",
            judge: once(({ tally }) => tally.downed >= 2),
          },
        ],
      },
    ],
  },
  "first-checkride": {
    setting: { type: "train", skill: "rookie" },
    loadout: ARMED,
    goals: [
      {
        title: "Checkride",
        parSeconds: 150,
        moves: [
          {
            cue: "BRING IT DOWN",
            how: "Hold fire until you pass each other. Then anything goes",
            judge: untilWon,
          },
        ],
      },
    ],
  },
};
