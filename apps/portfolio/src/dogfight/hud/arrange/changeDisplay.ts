import {
  type Arrangement,
  type Display,
  type Item,
  type ItemPlace,
  LIMITS,
  PLAIN,
  PLAIN_ITEM,
} from "@/deck/arrangement";
import { arrange, arrangeForNow, useLook } from "@/deck/useLook";
import { isInVr } from "../../vr/useVr";

/** What the visitor looks at now. The display itself knows it as `Scope.display`. */
export const displayNow = (): Display => {
  if (isInVr()) return "worn";
  if (!matchMedia("(pointer: coarse)").matches) return "desk";

  return innerHeight > innerWidth ? "upright" : "sideways";
};

export const arrangementOf = (display = displayNow()): Arrangement =>
  useLook.getState().displays[display] ?? PLAIN;

type Range = { least: number; most: number };

/** Steps do not add up to what they should: nobody needs more places than this. */
const tidy = (value: number): number => Math.round(value * 1000) / 1000;

const within = ({ least, most }: Range, value: number): number =>
  tidy(Math.min(Math.max(value, least), most));

export type Measure = "spread" | "text" | "down" | "aimDegrees";

/** Turns one thing of the whole display up or down by some steps. */
export const stepDisplay = (measure: Measure, steps: number): void => {
  const arrangement = arrangementOf();
  const range = LIMITS[measure];

  arrange(displayNow(), {
    ...arrangement,
    [measure]: within(range, arrangement[measure] + steps * range.step),
  });
};

/** Changes one item. While it is dragged that is not kept yet. */
export const changeItem = (
  item: Item,
  change: Partial<ItemPlace>,
  isKept = true,
): void => {
  const arrangement = arrangementOf();
  const place = { ...PLAIN_ITEM, ...arrangement.items[item], ...change };
  const save = isKept ? arrange : arrangeForNow;

  save(displayNow(), {
    ...arrangement,
    items: {
      ...arrangement.items,
      [item]: {
        ...place,
        right: tidy(place.right),
        down: tidy(place.down),
        size: within(LIMITS.size, place.size),
      },
    },
  });
};

export const placeNow = (item: Item): ItemPlace =>
  arrangementOf().items[item] ?? PLAIN_ITEM;

/** @param degrees Under the middle of the sight */
export const aimAt = (degrees: number, isKept = true): void => {
  const save = isKept ? arrange : arrangeForNow;

  save(displayNow(), {
    ...arrangementOf(),
    aimDegrees: within(LIMITS.aimDegrees, degrees),
  });
};

/** Has one item, or all of the display, as the helmet comes. */
export const putBack = (item: Item | null): void => {
  const arrangement = arrangementOf();

  if (item === null) arrange(displayNow(), PLAIN);
  else {
    const { [item]: _moved, ...items } = arrangement.items;

    arrange(displayNow(), { ...arrangement, items });
  }
};

export const isPlain = (): boolean => {
  const { items, ...rest } = arrangementOf();

  return (
    Object.keys(items).length === 0 &&
    rest.spread === 1 &&
    rest.text === 1 &&
    rest.down === 0 &&
    rest.aimDegrees === 0
  );
};
