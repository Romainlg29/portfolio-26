import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type FlyingSeat, takeSeat } from "../src/jet/cockpit/seat";
import { pressSeatKey } from "../src/dogfight/seat/seatKeys";
import { press } from "../src/jet/cockpit/actions";
import { liveOf } from "../src/jet/cockpit/useLivePage";
import { wideScreenTiles } from "../src/jet/cockpit/paintWideScreen";
import {
  chooseFight,
  FLYING_PAGES,
  keepPanes,
  nextSplit,
  resetSetup,
  screenSetup,
  togglePage,
} from "../src/jet/cockpit/screenSetup";
import { openScreens } from "../src/jet/cockpit/takeOff";
import {
  type PageId,
  pagesInSight,
  showPage,
  switchTo,
  useCockpit,
} from "../src/jet/cockpit/useCockpit";
import { useWeightOnWheels } from "../src/jet/sensors";

const WHOLE = "whole";
const burning = {
  nose: WHOLE,
  body: WHOLE,
  leftWing: WHOLE,
  rightWing: WHOLE,
  leftRudder: WHOLE,
  rightRudder: WHOLE,
  leftEngine: "burning",
  rightEngine: WHOLE,
};

const tracks = Array.from({ length: 7 }, (_track, index) => ({
  id: `0${index + 1}`,
  kind: "fighter",
  allegiance: "hostile",
  bearingDegrees: index * 5,
  elevationDegrees: 0,
  rangeMeters: 5000 * (index + 1),
  headingDegrees: 0,
  altitudeMeters: 3000,
  metersPerSecond: 200,
  closureMetersPerSecond: 100,
  seenBy: { radar: true },
}));

const seat = {
  act: vi.fn(),
  readTracks: () => tracks,
  readSightings: () => [],
  readEmitters: () => [],
  readLockedId: () => null,
  readTargetId: () => null,
  readRadar: () => "search",
  readRadarReach: () => 60,
  readRadarRange: () => 0,
  readCautions: () => [],
  readCondition: () => burning,
  readFuelKilograms: () => 3000,
  readSecondsToTurnBack: () => null,
  readIsLimiterOff: () => false,
  readHelmet: () => ({}),
  readFlown: () => ({ metersPerSecond: 250, altitudeMeters: 5000 }),
  readSystems: () => ({
    engines: [1, 1],
    auxiliary: 0,
    gear: 0,
    ice: 0,
    bay: 0,
    gearWholeness: 1,
    bayWholeness: 1,
    legs: [1, 1, 1],
    tyres: [1, 1, 1],
  }),
  throwSwitches: vi.fn(),
  trim: vi.fn(),
  readArms: () => ({
    stores: {},
    weapon: "aam_short_range",
    rounds: 1,
    flares: 1,
    chaff: 1,
    lockShare: 0,
    isBayOpen: false,
  }),
} as unknown as FlyingSeat;

let leave = (): void => undefined;

beforeEach(() => {
  useWeightOnWheels.setState({ isOnWheels: false });
  leave = takeSeat(seat);
  openScreens("dogfight");
});

afterEach(() => {
  resetSetup();
  leave();
  switchTo("radar", false);
  useWeightOnWheels.setState({ isOnWheels: true });
  showPage("home");
});

const tileOf = (id: string) =>
  wideScreenTiles(null).find((tile) => tile.id === id)!;

const split = (...pages: readonly PageId[]): void => {
  keepPanes(pages);
  openScreens("dogfight");
};

describe("a split screen", () => {
  it("adds a page at each press, then is whole again on the one chosen", () => {
    showPage("radar");
    tileOf("split").activate();
    expect(pagesInSight()).toEqual(["radar", "defence"]);
    tileOf("split").activate();
    expect(pagesInSight()).toEqual(["radar", "defence", "tactical"]);
    tileOf("split").activate();
    expect(pagesInSight()).toEqual(["radar"]);
  });

  it("has the tabs change the part that is chosen, and no other", () => {
    split("radar", "defence");
    tileOf("pane-defence").activate();
    tileOf("page-stores").activate();

    expect(pagesInSight()).toEqual(["radar", "stores"]);
    expect(useCockpit.getState().page).toBe("stores");
  });

  it("has two parts change places for a tab that is shown already", () => {
    split("radar", "defence");
    tileOf("page-defence").activate();

    expect(pagesInSight()).toEqual(["defence", "radar"]);
    expect(useCockpit.getState().page).toBe("defence");
  });

  it("stays as it is when a switch asks for a page that is there", () => {
    split("defence", "radar");
    press("radar");

    expect(pagesInSight()).toEqual(["defence", "radar"]);
  });

  it("is there again in the next fight, and only in that kind", () => {
    split("radar", "defence");
    tileOf("page-lights").activate();
    openScreens("dogfight");
    expect(pagesInSight()).toEqual(["lights", "defence"]);

    openScreens("bvr");
    expect(pagesInSight()).toEqual(["radar"]);
    chooseFight("dogfight");
  });
});

describe("a split screen in flight", () => {
  it("is worked by keys too, past the pages that are shown", () => {
    pressSeatKey("splitScreen");
    expect(pagesInSight()).toEqual(["tactical", "radar"]);
    pressSeatKey("nextPane");
    expect(useCockpit.getState().page).toBe("radar");
    pressSeatKey("nextPage");
    expect(pagesInSight()).toEqual(["tactical", "defence"]);
    pressSeatKey("nextPane");
    pressSeatKey("nextPage");
    expect(pagesInSight()).toEqual(["radar", "defence"]);
  });

  it("goes on as often as the quickest of its pages", () => {
    expect(liveOf("defence", ["defence", "radar"])?.milliseconds).toBe(
      liveOf("radar")?.milliseconds,
    );
    expect(liveOf("lights", ["lights", "stores"])?.milliseconds).toBe(
      liveOf("stores")?.milliseconds,
    );
  });

  it("is whole on the ground, whose pages need all of it", () => {
    split("radar", "defence");
    leave();
    showPage("stores");

    expect(pagesInSight()).toEqual(["stores"]);
  });
});

const triples = FLYING_PAGES.map((page, index) => [
  page,
  FLYING_PAGES[(index + 1) % FLYING_PAGES.length]!,
  FLYING_PAGES[(index + 2) % FLYING_PAGES.length]!,
]);

describe("the parts of a split screen", () => {
  it.each([...triples, ...triples.map((pages) => pages.slice(0, 2))])(
    "have keys that do not lie over each other: %s %s %s",
    (...pages) => {
      split(...pages.filter((page) => page !== undefined));

      const tiles = wideScreenTiles(null);

      expect(new Set(tiles.map(({ id }) => id)).size).toBe(tiles.length);
      for (const [index, { id, box }] of tiles.entries()) {
        expect(box.x, id).toBeGreaterThanOrEqual(20);
        expect(box.x + box.width, id).toBeLessThanOrEqual(720);
        expect(box.y + box.height, id).toBeLessThanOrEqual(222);

        for (const other of tiles.slice(index + 1)) {
          const isApart =
            box.x + box.width <= other.box.x + 0.01 ||
            other.box.x + other.box.width <= box.x + 0.01 ||
            box.y + box.height <= other.box.y + 0.01 ||
            other.box.y + other.box.height <= box.y + 0.01;

          expect(isApart, `${id} and ${other.id}`).toBe(true);
        }
      }
    },
  );
});

describe("the split that is set in the hangar", () => {
  it("goes round from one page to three", () => {
    nextSplit();
    expect(screenSetup().panes).toEqual(["tactical", "radar"]);
    nextSplit();
    expect(screenSetup().panes).toHaveLength(3);
    nextSplit();
    expect(screenSetup().panes).toEqual([]);
  });

  it("loses a page whose tab is taken off", () => {
    keepPanes(["radar", "defence"]);
    togglePage("defence");

    expect(screenSetup().panes).toEqual([]);
  });
});
