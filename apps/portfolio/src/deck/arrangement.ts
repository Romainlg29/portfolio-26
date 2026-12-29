import * as z from "zod/mini";

/** What the helmet's display is made of, but for what marks the world. */
export const ITEMS = [
  "speed",
  "altitude",
  "heading",
  "clock",
  "weapons",
  "cautions",
  "damage",
  "warnings",
  "hints",
] as const;

export type Item = (typeof ITEMS)[number];

/** Each has room for another arrangement: a phone's is none for a headset. */
export const DISPLAYS = ["worn", "desk", "upright", "sideways"] as const;

export type Display = (typeof DISPLAYS)[number];

export const LIMITS = {
  /** How far from the middle everything is, as a share of where it was made for */
  spread: { least: 0.4, most: 1.2, step: 0.1 },
  /** How large it is written */
  text: { least: 0.6, most: 1.6, step: 0.1 },
  /** The same for one item, over that */
  size: { least: 0.5, most: 2, step: 0.1 },
  /** How far all of it is moved down, in heights of the picture */
  down: { least: -0.25, most: 0.25, step: 0.025 },
  /** How far under the middle of the sight the lock's circle is */
  aimDegrees: { least: -10, most: 15, step: 1 },
} as const;

type Limit = { least: number; most: number };

// Named so, as it is no promise's
const { catch: orElse } = z;

const within = ({ least, most }: Limit, plain: number) =>
  orElse(z.number().check(z.minimum(least), z.maximum(most)), plain);

const anywhere = within({ least: -2, most: 2 }, 0);

const itemPlace = z.object({
  /** From where it was made for, in heights of the picture */
  right: anywhere,
  down: anywhere,
  size: within(LIMITS.size, 1),
  isHidden: orElse(z.boolean(), false),
});

const arrangement = z.object({
  spread: within(LIMITS.spread, 1),
  text: within(LIMITS.text, 1),
  down: within(LIMITS.down, 0),
  aimDegrees: within(LIMITS.aimDegrees, 0),
  items: orElse(z.partialRecord(z.enum(ITEMS), itemPlace), {}),
});

/** How one display is laid out. */
export type Arrangement = z.infer<typeof arrangement>;
export type ItemPlace = z.infer<typeof itemPlace>;

/** Of each display that somebody has arranged. */
export const savedDisplays = orElse(
  z.partialRecord(z.enum(DISPLAYS), arrangement),
  {},
);

/** As the helmet comes. */
export const PLAIN: Arrangement = {
  spread: 1,
  text: 1,
  down: 0,
  aimDegrees: 0,
  items: {},
};

export const PLAIN_ITEM: ItemPlace = {
  right: 0,
  down: 0,
  size: 1,
  isHidden: false,
};

/** What would kill the pilot, or is the lesson itself, is always there. */
export const canHide = (item: Item): boolean =>
  item !== "warnings" && item !== "hints";
