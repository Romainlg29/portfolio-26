import type { CueName } from "./cues";
import type { Strike } from "./synthesis/strike";

/** The sounds nobody asks for by name: the engines and the jet's parts. */
export type StrikeName = CueName | "reheat" | "partStop";

/** How a short sound is made, and how it is heard. */
type StrikeRecipe = Strike & {
  /** A metre away */
  level: number;
  /** How many takes of it there are, for no two in a row to be the same */
  takes?: number;
  /** For something large, how far away it is as loud as a metre away */
  meters?: number;
};

const CLACK = { fromHertz: 1800, toHertz: 7000, fadeSeconds: 0.003 } as const;

/** What is moved by a finger: short, dry, and soft. */
const HANDLED: readonly (readonly [StrikeName, StrikeRecipe])[] = [
  [
    "key",
    {
      seconds: 0.11,
      level: 0.34,
      takes: 5,
      rings: [
        { hertz: 1850, fadeSeconds: 0.004, level: 0.12 },
        { hertz: 410, fadeSeconds: 0.009, level: 0.3, atSeconds: 0.004 },
        { hertz: 175, fadeSeconds: 0.016, level: 0.5, atSeconds: 0.006 },
      ],
      bursts: [
        { ...CLACK, level: 0.35 },
        {
          fromHertz: 500,
          toHertz: 2600,
          fadeSeconds: 0.008,
          level: 0.4,
          atSeconds: 0.005,
        },
      ],
    },
  ],
  [
    "mouse",
    {
      seconds: 0.07,
      level: 0.24,
      takes: 3,
      rings: [
        { hertz: 2900, fadeSeconds: 0.003, level: 0.3 },
        { hertz: 1250, fadeSeconds: 0.005, level: 0.35 },
      ],
      bursts: [{ ...CLACK, level: 0.5 }],
    },
  ],
  [
    "tile",
    {
      seconds: 0.06,
      level: 0.2,
      takes: 2,
      rings: [
        { hertz: 980, fadeSeconds: 0.007, level: 0.45, riseSeconds: 0.001 },
        { hertz: 230, fadeSeconds: 0.012, level: 0.4 },
      ],
    },
  ],
  [
    "push",
    {
      seconds: 0.12,
      level: 0.3,
      takes: 3,
      rings: [
        { hertz: 720, fadeSeconds: 0.007, level: 0.35 },
        { hertz: 260, fadeSeconds: 0.014, level: 0.4 },
        { hertz: 1500, fadeSeconds: 0.004, level: 0.2, atSeconds: 0.055 },
      ],
      bursts: [
        { ...CLACK, level: 0.22 },
        { ...CLACK, level: 0.12, atSeconds: 0.055 },
      ],
    },
  ],
  [
    "detent",
    {
      seconds: 0.05,
      level: 0.2,
      takes: 3,
      rings: [{ hertz: 1650, fadeSeconds: 0.004, level: 0.5 }],
      bursts: [{ ...CLACK, level: 0.3 }],
    },
  ],
  [
    "switch",
    {
      seconds: 0.16,
      level: 0.42,
      takes: 3,
      rings: [
        { hertz: 1420, fadeSeconds: 0.012, level: 0.28, atSeconds: 0.011 },
        { hertz: 2650, fadeSeconds: 0.009, level: 0.2, atSeconds: 0.011 },
        { hertz: 4180, fadeSeconds: 0.006, level: 0.1, atSeconds: 0.011 },
        { hertz: 235, fadeSeconds: 0.018, level: 0.45, atSeconds: 0.011 },
      ],
      bursts: [
        { ...CLACK, level: 0.12 },
        { ...CLACK, level: 0.55, atSeconds: 0.011 },
      ],
    },
  ],
  [
    "guard",
    {
      seconds: 0.26,
      level: 0.36,
      takes: 2,
      rings: [
        { hertz: 690, fadeSeconds: 0.022, level: 0.35, atSeconds: 0.07 },
        { hertz: 1530, fadeSeconds: 0.018, level: 0.25, atSeconds: 0.07 },
        { hertz: 2340, fadeSeconds: 0.012, level: 0.16, atSeconds: 0.07 },
      ],
      bursts: [
        {
          fromHertz: 900,
          toHertz: 3800,
          fadeSeconds: 0.02,
          level: 0.12,
          riseSeconds: 0.03,
        },
        { ...CLACK, level: 0.4, atSeconds: 0.07 },
      ],
    },
  ],
  [
    "button",
    {
      seconds: 0.4,
      level: 0.6,
      rings: [
        { hertz: 92, fadeSeconds: 0.06, level: 0.7 },
        { hertz: 330, fadeSeconds: 0.028, level: 0.35 },
        { hertz: 1900, fadeSeconds: 0.01, level: 0.18 },
        { hertz: 240, fadeSeconds: 0.02, level: 0.2, atSeconds: 0.19 },
      ],
      bursts: [
        { ...CLACK, level: 0.45 },
        { ...CLACK, level: 0.2, atSeconds: 0.19 },
      ],
    },
  ],
];

/** What the jet does by itself: heavier, or a voice. */
const MACHINES: readonly (readonly [StrikeName, StrikeRecipe])[] = [
  [
    "relay",
    {
      seconds: 0.3,
      level: 0.75,
      takes: 2,
      rings: [
        { hertz: 118, fadeSeconds: 0.035, level: 0.7 },
        { hertz: 880, fadeSeconds: 0.016, level: 0.3 },
        { hertz: 2150, fadeSeconds: 0.01, level: 0.2 },
        { hertz: 940, fadeSeconds: 0.012, level: 0.14, atSeconds: 0.013 },
      ],
      bursts: [
        { ...CLACK, level: 0.5 },
        { ...CLACK, level: 0.2, atSeconds: 0.013 },
      ],
    },
  ],
  [
    "tone",
    {
      seconds: 1.1,
      level: 0.16,
      rings: [
        { hertz: 784, fadeSeconds: 0.16, level: 0.5, riseSeconds: 0.012 },
        {
          hertz: 1175,
          fadeSeconds: 0.24,
          level: 0.5,
          riseSeconds: 0.012,
          atSeconds: 0.14,
        },
      ],
    },
  ],
  [
    "caution",
    {
      seconds: 0.8,
      level: 0.2,
      rings: [0, 0.32].flatMap((atSeconds) => [
        {
          hertz: 620,
          fadeSeconds: 0.09,
          level: 0.55,
          riseSeconds: 0.01,
          atSeconds,
        },
        {
          hertz: 1240,
          fadeSeconds: 0.07,
          level: 0.2,
          riseSeconds: 0.01,
          atSeconds,
        },
      ]),
    },
  ],
  [
    // The spark's ticking, then the fuel that takes, softly
    "igniter",
    {
      seconds: 1.6,
      level: 0.55,
      meters: 4,
      rings: [
        {
          hertz: 74,
          toHertz: 38,
          fadeSeconds: 0.3,
          level: 0.16,
          riseSeconds: 0.09,
          atSeconds: 0.42,
        },
      ],
      bursts: [
        ...[0, 0.11, 0.22, 0.33, 0.44].map((atSeconds) => ({
          ...CLACK,
          level: 0.9,
          atSeconds,
        })),
        {
          fromHertz: 60,
          toHertz: 420,
          fadeSeconds: 0.32,
          level: 0.13,
          riseSeconds: 0.12,
          atSeconds: 0.42,
        },
      ],
    },
  ],
  [
    "reheat",
    {
      seconds: 2.2,
      level: 1,
      meters: 6,
      rings: [
        {
          hertz: 82,
          toHertz: 27,
          fadeSeconds: 0.4,
          level: 0.8,
          riseSeconds: 0.012,
        },
      ],
      bursts: [
        {
          fromHertz: 40,
          toHertz: 700,
          fadeSeconds: 0.32,
          level: 0.55,
          riseSeconds: 0.015,
        },
        {
          fromHertz: 500,
          toHertz: 4200,
          fadeSeconds: 0.09,
          level: 0.18,
          riseSeconds: 0.006,
        },
      ],
    },
  ],
  [
    "partStop",
    {
      seconds: 0.4,
      level: 0.5,
      takes: 2,
      meters: 2,
      rings: [
        { hertz: 104, fadeSeconds: 0.06, level: 0.6 },
        { hertz: 372, fadeSeconds: 0.03, level: 0.25 },
      ],
      bursts: [
        { fromHertz: 200, toHertz: 1600, fadeSeconds: 0.02, level: 0.3 },
      ],
    },
  ],
  [
    "canopyLatch",
    {
      seconds: 0.8,
      level: 0.8,
      meters: 2,
      rings: [
        { hertz: 78, fadeSeconds: 0.1, level: 0.7 },
        { hertz: 214, fadeSeconds: 0.06, level: 0.35 },
        { hertz: 486, fadeSeconds: 0.05, level: 0.2 },
        { hertz: 940, fadeSeconds: 0.03, level: 0.14 },
        { hertz: 610, fadeSeconds: 0.03, level: 0.25, atSeconds: 0.13 },
        { hertz: 1750, fadeSeconds: 0.02, level: 0.14, atSeconds: 0.13 },
      ],
      bursts: [
        { fromHertz: 200, toHertz: 2400, fadeSeconds: 0.02, level: 0.45 },
        { ...CLACK, level: 0.25, atSeconds: 0.13 },
      ],
    },
  ],
  [
    "canopyJettison",
    {
      seconds: 2.6,
      level: 1,
      meters: 3,
      rings: [
        { hertz: 120, toHertz: 40, fadeSeconds: 0.18, level: 0.8 },
        { hertz: 530, fadeSeconds: 0.12, level: 0.12 },
        { hertz: 1310, fadeSeconds: 0.09, level: 0.08 },
      ],
      bursts: [
        { fromHertz: 80, toHertz: 6500, fadeSeconds: 0.05, level: 0.7 },
        {
          fromHertz: 80,
          toHertz: 4000,
          fadeSeconds: 0.05,
          level: 0.35,
          atSeconds: 0.045,
        },
        {
          fromHertz: 250,
          toHertz: 1800,
          fadeSeconds: 0.55,
          level: 0.25,
          riseSeconds: 0.1,
        },
      ],
    },
  ],
  [
    "ejectionSeat",
    {
      seconds: 3.6,
      level: 1.1,
      meters: 3,
      rings: [{ hertz: 96, toHertz: 30, fadeSeconds: 0.3, level: 0.8 }],
      bursts: [
        { fromHertz: 60, toHertz: 5000, fadeSeconds: 0.06, level: 0.7 },
        {
          fromHertz: 70,
          toHertz: 900,
          fadeSeconds: 0.9,
          level: 0.55,
          riseSeconds: 0.12,
          atSeconds: 0.1,
        },
        {
          fromHertz: 700,
          toHertz: 5200,
          fadeSeconds: 0.6,
          level: 0.3,
          riseSeconds: 0.1,
          atSeconds: 0.1,
        },
      ],
    },
  ],
];

/** How every short sound is made, by its name. */
export const strikes: ReadonlyMap<StrikeName, StrikeRecipe> = new Map([
  ...HANDLED,
  ...MACHINES,
]);
