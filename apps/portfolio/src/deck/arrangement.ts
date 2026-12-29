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

/** The pages of the wide screen that a hand can take out, as the jet flies. */
export const LOOSE_PAGES = [
  "tactical",
  "radar",
  "defence",
  "stores",
  "systems",
  "lights",
] as const;

export type LoosePage = (typeof LOOSE_PAGES)[number];

/** As many as there are at once: each is one more picture to draw. */
export const MOST_LOOSE_PAGES = 3;

/** How far from the eyes something is hung, in metres. */
export const HANGS_METERS = { least: 0.25, most: 20 } as const;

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

const anyWay = { least: -HANGS_METERS.most, most: HANGS_METERS.most } as const;
const meters = within(anyWay, 0);
const turn = within({ least: -1, most: 1 }, 0);

/** Where a hand has hung something in a headset, from the eyes of the seat. */
const hung = z.object({
  x: meters,
  y: meters,
  z: within(anyWay, -1),
  /** How it is turned: a quaternion, whose `w` is the real part */
  turn: orElse(z.tuple([turn, turn, turn, turn]), [0, 0, 0, 1]),
  /** Whether it stays in the cockpit, and does not go with the head */
  isFixed: orElse(z.boolean(), false),
});

const itemPlace = z.object({
  /** From where it was made for, in heights of the picture */
  right: anywhere,
  down: anywhere,
  size: within(LIMITS.size, 1),
  isHidden: orElse(z.boolean(), false),
  /** Or null for one that is on the display itself, as far off as the world */
  hung: orElse(z.nullable(hung), null),
});

const pagePlace = z.object({
  size: within(LIMITS.size, 1),
  hung,
});

const arrangement = z.object({
  spread: within(LIMITS.spread, 1),
  text: within(LIMITS.text, 1),
  down: within(LIMITS.down, 0),
  aimDegrees: within(LIMITS.aimDegrees, 0),
  items: orElse(z.partialRecord(z.enum(ITEMS), itemPlace), {}),
  /** Of the wide screen, taken out of it */
  pages: orElse(z.partialRecord(z.enum(LOOSE_PAGES), pagePlace), {}),
});

/** How one display is laid out. */
export type Arrangement = z.infer<typeof arrangement>;
export type ItemPlace = z.infer<typeof itemPlace>;
export type PagePlace = z.infer<typeof pagePlace>;
export type Hung = z.infer<typeof hung>;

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
  pages: {},
};

export const PLAIN_ITEM: ItemPlace = {
  right: 0,
  down: 0,
  size: 1,
  isHidden: false,
  hung: null,
};

/** What would kill the pilot, or is the lesson itself, is always there. */
export const canHide = (item: Item): boolean =>
  item !== "warnings" && item !== "hints";
