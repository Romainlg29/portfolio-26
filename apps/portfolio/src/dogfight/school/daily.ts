import { Vector3 } from "three";
import * as z from "zod/mini";
import { SKIES } from "../net/messages";
import type { FixedGates } from "./GateCourse";
import { CLEAN, type FlownLesson, type Goal, readRange } from "./flownLesson";
import { formatSeconds } from "./formatSeconds";
import type { JudgeMaker } from "./judges";

/** So many rings are one goal. The ghost and the praise go by goals. */
const RINGS_A_LEG = 4;
const LEGS = ["First leg", "Second leg", "Last leg"] as const;

const place = z.tuple([z.number(), z.number(), z.number()]);

const daily = z.object({
  task: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("rings"),
      places: z.array(place),
      radiusMeters: z.number(),
      isLow: z.boolean(),
    }),
    z.object({ type: z.literal("drones"), count: z.number() }),
  ]),
  sky: z.enum(SKIES),
  parSeconds: z.number(),
});

/** What is to be done on a day, as `daily.rs` in `crates/combat` draws it. */
export type Daily = z.infer<typeof daily>;
type Rings = Extract<Daily["task"], { type: "rings" }>;
type Drones = Extract<Daily["task"], { type: "drones" }>;

export const readDaily = (told: unknown): Daily => z.parse(daily, told);

/** Done with the next drone that goes down. */
const downOne: JudgeMaker = ({ tally }) => {
  const before = tally.downed;

  return (moment) => (moment.tally.downed > before ? 1 : 0);
};

const legsOf = (
  { places, radiusMeters, isLow }: Rings,
  parSeconds: number,
): readonly Goal[] => {
  const rings = places.map((numbers) => new Vector3(...numbers));
  const legs = Math.ceil(rings.length / RINGS_A_LEG);

  return Array.from({ length: legs }, (_leg, index): Goal => {
    const from = index * RINGS_A_LEG;
    const judge: FixedGates = {
      places: rings.slice(from, from + RINGS_A_LEG),
      radiusMeters,
    };

    return {
      title: LEGS[index] ?? `Leg ${index + 1}`,
      parSeconds: parSeconds / legs,
      moves: [
        {
          cue: "THROUGH THE RINGS",
          how: isLow
            ? "They follow the ground. Go back for one that you miss."
            : "Look at the ring after the next. Go back for one that you miss.",
          judge,
        },
      ],
    };
  });
};

const dronesOf = ({ count }: Drones, parSeconds: number): readonly Goal[] =>
  Array.from({ length: count }, (_drone, index) => ({
    title: `Drone ${index + 1}`,
    parSeconds: parSeconds / count,
    moves: [
      {
        cue: "SHOOT IT DOWN",
        how: "From behind, until it fills the sight: {gun}, in short bursts",
        judge: downOne,
      },
    ],
  }));

/** The challenge of a day, to be flown as the lessons are. */
export const lessonOfDay = ({ task, sky, parSeconds }: Daily): FlownLesson => {
  const areRings = task.type === "rings";

  return {
    setting: { type: "playground", drill: areRings ? "free" : "drones" },
    sky,
    loadout: CLEAN,
    goals: areRings ? legsOf(task, parSeconds) : dronesOf(task, parSeconds),
    reading: (moment, seconds) =>
      areRings
        ? `TIME ${formatSeconds(seconds)}`
        : `TIME ${formatSeconds(seconds)}   ${readRange(moment)}`,
  };
};
