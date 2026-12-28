import type { JetCondition, JetPart } from "../../seat";

/** Places on the jet from above, metres: to the right, and towards its tail. */
type Outline = readonly (readonly [number, number])[];

/** From its nose to its nozzles, and where the middle of that is. */
export const PLAN = { length: 16.3, middle: -0.5 } as const;

const onLeft = (outline: Outline): Outline =>
  outline.map(([x, z]) => [-x, z] as const);

const RIGHT = {
  wing: [
    [2.2, -2.3],
    [6.8, 5],
    [6.7, 5.3],
    [5.1, 5.2],
    [3.9, 6.3],
    [2.9, 7.6],
    [2.2, 7.1],
  ],
  rudder: [
    [5.3, 5.6],
    [6.7, 5.7],
    [6.1, 7],
    [4.3, 6.4],
  ],
  engine: [
    [0.2, 2.9],
    [1.8, 2.9],
    [1.8, 6.6],
    [1.2, 7.6],
    [0.2, 7.6],
  ],
} as const satisfies Record<string, Outline>;

/** The jet from above, nose up, a little apart where one part ends. */
export const JET_PLAN: Readonly<Record<JetPart, Outline>> = {
  nose: [
    [0, -8.7],
    [0.5, -7.4],
    [1.05, -5],
    [-1.05, -5],
    [-0.5, -7.4],
  ],
  body: [
    [-1.1, -4.6],
    [1.1, -4.6],
    [1.8, -2.9],
    [1.8, 2.5],
    [-1.8, 2.5],
    [-1.8, -2.9],
  ],
  leftWing: onLeft(RIGHT.wing),
  rightWing: RIGHT.wing,
  leftRudder: onLeft(RIGHT.rudder),
  rightRudder: RIGHT.rudder,
  leftEngine: onLeft(RIGHT.engine),
  rightEngine: RIGHT.engine,
};

export const JET_PARTS = Object.keys(JET_PLAN) as readonly JetPart[];

/** Whether anything on it is not as it should be. */
export const isHurt = (condition: JetCondition): boolean =>
  JET_PARTS.some((part) => condition[part] !== "whole");
