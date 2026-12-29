import {
  type Arrangement,
  type Display,
  type Hung,
  type Item,
  type ItemPlace,
  LIMITS,
  type LoosePage,
  MOST_LOOSE_PAGES,
  type PagePlace,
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

const tidyHung = ({ x, y, z, turn, isFixed }: Hung): Hung => ({
  x: tidy(x),
  y: tidy(y),
  z: tidy(z),
  turn: [tidy(turn[0]), tidy(turn[1]), tidy(turn[2]), tidy(turn[3])],
  isFixed,
});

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
        hung: place.hung && tidyHung(place.hung),
      },
    },
  });
};

export const placeNow = (item: Item): ItemPlace =>
  arrangementOf().items[item] ?? PLAIN_ITEM;

/** Whether one more page can be taken out, or this one is already. */
export const canTakeOut = (page: LoosePage): boolean => {
  const { pages } = arrangementOf();

  return (
    pages[page] !== undefined || Object.keys(pages).length < MOST_LOOSE_PAGES
  );
};

/** Hangs a page of the wide screen somewhere, or puts it away for null. */
export const changePage = (
  page: LoosePage,
  place: PagePlace | null,
  isKept = true,
): void => {
  const arrangement = arrangementOf();
  const { [page]: _before, ...pages } = arrangement.pages;
  const save = isKept ? arrange : arrangeForNow;

  save(displayNow(), {
    ...arrangement,
    pages: place
      ? {
          ...pages,
          [page]: {
            size: within(LIMITS.size, place.size),
            hung: tidyHung(place.hung),
          },
        }
      : pages,
  });
};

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
  const { items, pages, ...rest } = arrangementOf();

  return (
    Object.keys(items).length === 0 &&
    Object.keys(pages).length === 0 &&
    rest.spread === 1 &&
    rest.text === 1 &&
    rest.down === 0 &&
    rest.aimDegrees === 0
  );
};
