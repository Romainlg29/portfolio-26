import { create } from "zustand";
import type { PageId, SmallPageId } from "./useCockpit";

/** How far the map shows, from the nearest. */
export const MAP_RANGES_METERS = [15, 30, 60] as const;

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

/** How the pilot wants the screens of a fight. */
export type ScreenSetup = {
  /** The wide one's tabs in their order: it opens on the first */
  pages: readonly PageId[];
  smallPage: SmallPageId;
  mapRangeMeters: number;
};

const STORAGE_KEY = "jet-screens";

export const FIRST_SETUP: ScreenSetup = {
  pages: FLYING_PAGES,
  smallPage: "horizon",
  mapRangeMeters: 30,
};

const pick = <Choice>(
  choices: readonly Choice[],
  wanted: unknown,
  otherwise: Choice,
): Choice => choices.find((choice) => choice === wanted) ?? otherwise;

/** Reads what was kept of a visit before, which anything may have written. */
export const parseSetup = (text: string | null): ScreenSetup => {
  if (text === null) return FIRST_SETUP;

  try {
    const saved = JSON.parse(text) as Partial<
      Record<keyof ScreenSetup, unknown>
    > | null;
    const asked: unknown[] = Array.isArray(saved?.pages) ? saved.pages : [];
    const pages = [...new Set(asked)].flatMap((wanted) =>
      FLYING_PAGES.filter((page) => page === wanted),
    );

    return {
      pages: pages.length > 0 ? pages : FIRST_SETUP.pages,
      smallPage: pick(
        FLYING_SMALL_PAGES,
        saved?.smallPage,
        FIRST_SETUP.smallPage,
      ),
      mapRangeMeters: pick<number>(
        MAP_RANGES_METERS,
        saved?.mapRangeMeters,
        FIRST_SETUP.mapRangeMeters,
      ),
    };
  } catch {
    return FIRST_SETUP;
  }
};

/** A browser can refuse its storage: it is then set for this visit. */
const readSaved = (): ScreenSetup => {
  try {
    return parseSetup(localStorage.getItem(STORAGE_KEY));
  } catch {
    return FIRST_SETUP;
  }
};

/** The screens of a fight, set in the hangar and kept between visits. */
export const useScreenSetup = create<ScreenSetup>()(readSaved);

const change = (setup: Partial<ScreenSetup>): void => {
  useScreenSetup.setState(setup);
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(useScreenSetup.getState()),
    );
  } catch {
    // Kept for this visit only
  }
};

/** Takes a page off the wide screen, or puts it back after the others. */
export const togglePage = (page: PageId): void => {
  const { pages } = useScreenSetup.getState();
  const others = pages.filter((other) => other !== page);

  // A screen with no page at all would have nothing to press
  if (others.length === 0) return;

  change({ pages: others.length < pages.length ? others : [...pages, page] });
};

const after = <Choice>(choices: readonly Choice[], choice: Choice): Choice =>
  choices[(choices.indexOf(choice) + 1) % choices.length]!;

export const nextSmallPage = (): void =>
  change({
    smallPage: after(FLYING_SMALL_PAGES, useScreenSetup.getState().smallPage),
  });

export const nextMapRange = (): void =>
  change({
    mapRangeMeters: after<number>(
      MAP_RANGES_METERS,
      useScreenSetup.getState().mapRangeMeters,
    ),
  });

export const resetSetup = (): void => change(FIRST_SETUP);

/** The hangar is another page: what is set there is taken in from here. */
export const followSetup = (): (() => void) => {
  const listening = new AbortController();

  addEventListener(
    "storage",
    ({ key }) => {
      if (key === STORAGE_KEY) useScreenSetup.setState(readSaved());
    },
    { signal: listening.signal },
  );

  return () => listening.abort();
};
