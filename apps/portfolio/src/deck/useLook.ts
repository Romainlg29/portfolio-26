import * as z from "zod/mini";
import { create } from "zustand";
import { type Arrangement, type Display, savedDisplays } from "./arrangement";
import {
  followRecords,
  RANK_NAMES,
  type RankId,
  readRank,
  starsFor,
} from "./useRecords";

const STORAGE_KEY = "dogfight-look";

/** How a jet can be painted, as `look.rs` in `crates/server` has it. */
export const PAINTS = ["grey", "ocean", "desert", "aggressor", "gold"] as const;
/** What the helmet can write in. */
export const VISORS = ["green", "amber", "aqua", "violet", "rose"] as const;

export type Paint = (typeof PAINTS)[number];
export type Visor = (typeof VISORS)[number];

/** Each comes with a rank of the school. */
export const PAINT_RANKS: Readonly<Record<Paint, RankId>> = {
  grey: "cadet",
  ocean: "wingman",
  desert: "flightLead",
  aggressor: "ace",
  gold: "legend",
};
export const VISOR_RANKS: Readonly<Record<Visor, RankId>> = {
  green: "cadet",
  amber: "wingman",
  aqua: "flightLead",
  violet: "ace",
  rose: "legend",
};

// Named so, as it is no promise's
const { catch: orElse } = z;

const saved = z.object({
  paint: orElse(z.enum(PAINTS), "grey"),
  visor: orElse(z.enum(VISORS), "green"),
  /** Where the helmet's display has what */
  displays: savedDisplays,
});

type Look = z.infer<typeof saved>;

const readSaved = (): Look => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

    return z.parse(saved, kept);
  } catch {
    // Spoilt, or a browser that keeps nothing
    return z.parse(saved, {});
  }
};

/** What the visitor has chosen of all that they have earned. */
export const useLook = create<Look>()(() => readSaved());

/** Takes over what another page has written. */
export const rereadLook = (): void => useLook.setState(readSaved());

/** The hangar and the dogfight in its frame are two pages, of one pilot and one jet. */
export const followLook = ({ key }: StorageEvent): void => {
  followRecords(key);
  if (key === STORAGE_KEY) rereadLook();
};

const wear = (look: Partial<Look>): void => {
  useLook.setState(look);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useLook.getState()));
  } catch {
    // Then only for as long as the page is open
  }
};

const withDisplay = (
  display: Display,
  arrangement: Arrangement,
): Pick<Look, "displays"> => ({
  displays: { ...useLook.getState().displays, [display]: arrangement },
});

/** Lays a display out, and keeps it so. */
export const arrange = (display: Display, arrangement: Arrangement): void =>
  wear(withDisplay(display, arrangement));

/** The same while something is still dragged: it is kept as it is let go of. */
export const arrangeForNow = (
  display: Display,
  arrangement: Arrangement,
): void => useLook.setState(withDisplay(display, arrangement));

export const hasEarned = (rank: RankId): boolean =>
  readRank().stars >= starsFor(rank);

/** The paint of the visitor's own jet. */
export const wornPaint = ({ paint }: Look = useLook.getState()): Paint =>
  hasEarned(PAINT_RANKS[paint]) ? paint : "grey";

export const wornVisor = ({ visor }: Look = useLook.getState()): Visor =>
  hasEarned(VISOR_RANKS[visor]) ? visor : "green";

/** What a key that is still to be earned says. */
export const describeEarning = (rank: RankId): string =>
  `${starsFor(rank)} stars: ${RANK_NAMES[rank]}`;

const PAINT_KEY = "wear-paint-";
const VISOR_KEY = "wear-visor-";

export const paintKeyId = (paint: Paint): string => `${PAINT_KEY}${paint}`;
export const visorKeyId = (visor: Visor): string => `${VISOR_KEY}${visor}`;

/** Puts on what a key stands for. Returns whether it is one of these keys. */
export const pressLook = (id: string): boolean => {
  const paint = PAINTS.find((one) => id === paintKeyId(one));
  const visor = VISORS.find((one) => id === visorKeyId(one));

  if (paint && hasEarned(PAINT_RANKS[paint])) wear({ paint });
  if (visor && hasEarned(VISOR_RANKS[visor])) wear({ visor });

  return paint !== undefined || visor !== undefined;
};
