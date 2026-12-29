import { create } from "zustand";
import { SCALES_METERS } from "../sensors";
import type { PageId, SmallPageId } from "./useCockpit";

/** What there is to fight: each has screens of its own. */
export const FIGHT_KINDS = ["dogfight", "bvr", "guns"] as const;
export type FightKind = (typeof FIGHT_KINDS)[number];

/** In the air: nothing of the ground, nor of what is set up on it. */
export const FLYING_PAGES: readonly PageId[] = [
  "tactical",
  "radar",
  "defence",
  "stores",
  "systems",
  "lights",
];

/** What the small screen can be left on. */
export const FLYING_SMALL_PAGES: readonly SmallPageId[] = [
  "horizon",
  "weapons",
  "systems",
];

/** The most pages that the wide screen has side by side. */
export const MOST_PANES = 3;

/** What one wants beside another page, the most useful first. */
const BESIDE: readonly PageId[] = [
  "radar",
  "defence",
  "tactical",
  "stores",
  "systems",
  "lights",
];

/** How the pilot wants the screens of a fight. */
export type ScreenSetup = {
  /** The wide one's tabs in their order: it opens on the first */
  pages: readonly PageId[];
  /** Those it opens on side by side, or none for the first tab alone */
  panes: readonly PageId[];
  smallPage: SmallPageId;
  /** How far the radar's page and the tactical one show */
  scaleMeters: number;
};

type Setups = Readonly<Record<FightKind, ScreenSetup>>;

const STORAGE_KEY = "jet-screens";

/** One near to the other is watched, and one far off is searched for. */
export const FIRST_SETUPS: Setups = {
  dogfight: {
    pages: FLYING_PAGES,
    panes: [],
    smallPage: "horizon",
    scaleMeters: 20_000,
  },
  bvr: {
    pages: ["radar", ...FLYING_PAGES.filter((page) => page !== "radar")],
    panes: [],
    smallPage: "weapons",
    scaleMeters: 80_000,
  },
  guns: {
    pages: FLYING_PAGES,
    panes: [],
    smallPage: "horizon",
    scaleMeters: 20_000,
  },
};

const pick = <Choice>(
  choices: readonly Choice[],
  wanted: unknown,
  otherwise: Choice,
): Choice => choices.find((choice) => choice === wanted) ?? otherwise;

/** The pages of the air among what was kept, each once. */
const parsePages = (kept: unknown): readonly PageId[] => {
  const asked: unknown[] = Array.isArray(kept) ? kept : [];

  return [...new Set(asked)].flatMap((wanted) =>
    FLYING_PAGES.filter((page) => page === wanted),
  );
};

/** One page alone is not beside any other: the screen is then whole. */
const asPanes = (pages: readonly PageId[]): readonly PageId[] =>
  pages.length > 1 ? pages.slice(0, MOST_PANES) : [];

const parseSetup = (kept: unknown, first: ScreenSetup): ScreenSetup => {
  const saved = (kept ?? {}) as Partial<Record<keyof ScreenSetup, unknown>>;
  const pages = parsePages(saved.pages);

  return {
    pages: pages.length > 0 ? pages : first.pages,
    // Kept before there were any, it has none
    panes: asPanes(parsePages(saved.panes)),
    smallPage: pick(FLYING_SMALL_PAGES, saved.smallPage, first.smallPage),
    scaleMeters: pick<number>(
      SCALES_METERS,
      saved.scaleMeters,
      first.scaleMeters,
    ),
  };
};

/** Reads what was kept of a visit before, which anything may have written. */
export const parseSetups = (text: string | null): Setups => {
  try {
    const saved = JSON.parse(text ?? "null") as Partial<
      Record<FightKind, unknown>
    > | null;

    return {
      dogfight: parseSetup(saved?.dogfight, FIRST_SETUPS.dogfight),
      bvr: parseSetup(saved?.bvr, FIRST_SETUPS.bvr),
      guns: parseSetup(saved?.guns, FIRST_SETUPS.guns),
    };
  } catch {
    return FIRST_SETUPS;
  }
};

/** A browser can refuse its storage: it is then set for this visit. */
const readSaved = (): Setups => {
  try {
    return parseSetups(localStorage.getItem(STORAGE_KEY));
  } catch {
    return FIRST_SETUPS;
  }
};

type SetupState = {
  /** The fight that is on, or whose screens are being set */
  fight: FightKind;
  setups: Setups;
};

/** The screens of a fight, set in the hangar and kept between visits. */
export const useScreenSetup = create<SetupState>()(() => ({
  fight: "dogfight",
  setups: readSaved(),
}));

export const screenSetup = (): ScreenSetup => {
  const { fight, setups } = useScreenSetup.getState();

  return setups[fight];
};

export const isAsBuilt = (): boolean =>
  JSON.stringify(screenSetup()) ===
  JSON.stringify(FIRST_SETUPS[useScreenSetup.getState().fight]);

const change = (changed: Partial<ScreenSetup>): void => {
  const { fight, setups } = useScreenSetup.getState();
  const next = { ...setups, [fight]: { ...setups[fight], ...changed } };

  useScreenSetup.setState({ setups: next });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Kept for this visit only
  }
};

/** Takes a page off the wide screen, or puts it back after the others. */
export const togglePage = (page: PageId): void => {
  const { pages, panes } = screenSetup();
  const others = pages.filter((other) => other !== page);

  // A screen with no page at all would have nothing to press
  if (others.length === 0) return;

  change(
    others.length < pages.length
      ? { pages: others, panes: asPanes(panes.filter((pane) => pane !== page)) }
      : { pages: [...pages, page] },
  );
};

/** Has a fight begin with these side by side, or with none. */
export const keepPanes = (panes: readonly PageId[]): void =>
  change({ panes: asPanes(panes) });

/**
 * The same screen in one part more, or whole again after the last.
 * @param shown What it shows now: more than one is side by side
 * @returns Those side by side, or none for a whole screen
 */
export const splitFurther = (
  shown: readonly PageId[],
  pages: readonly PageId[],
): readonly PageId[] => {
  if (shown.length >= MOST_PANES) return [];

  const next = BESIDE.find(
    (page) => pages.includes(page) && !shown.includes(page),
  );

  return next ? [...shown, next] : [];
};

/** Splits the screen that a fight begins with. */
export const nextSplit = (): void => {
  const { pages, panes } = screenSetup();

  keepPanes(splitFurther(panes.length > 0 ? panes : [pages[0]!], pages));
};

const after = <Choice>(choices: readonly Choice[], choice: Choice): Choice =>
  choices[(choices.indexOf(choice) + 1) % choices.length]!;

export const chooseFight = (fight: FightKind): void =>
  useScreenSetup.setState({ fight });

export const nextFight = (): void =>
  chooseFight(after(FIGHT_KINDS, useScreenSetup.getState().fight));

export const nextSmallPage = (): void =>
  change({ smallPage: smallPageAfter(screenSetup().smallPage) });

/** Which comes after one, of those there are in a fight. */
export const smallPageAfter = (page: SmallPageId): SmallPageId =>
  after(FLYING_SMALL_PAGES, page);

export const nextScale = (): void =>
  change({
    scaleMeters: after<number>(SCALES_METERS, screenSetup().scaleMeters),
  });

export const resetSetup = (): void =>
  change(FIRST_SETUPS[useScreenSetup.getState().fight]);

/** Takes over what another page has written. */
export const rereadSetup = (): void =>
  useScreenSetup.setState({ setups: readSaved() });

/** The hangar is another page: what is set there is taken in from here. */
export const followSetup = (): (() => void) => {
  const listening = new AbortController();

  addEventListener(
    "storage",
    ({ key }) => {
      if (key === STORAGE_KEY) rereadSetup();
    },
    { signal: listening.signal },
  );

  return () => listening.abort();
};
