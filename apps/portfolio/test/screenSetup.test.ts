import { afterEach, describe, expect, it } from "vitest";
import {
  chooseFight,
  FIGHT_KINDS,
  FIRST_SETUPS,
  nextScale,
  parseSetups,
  resetSetup,
  screenSetup,
  togglePage,
} from "../src/jet/cockpit/screenSetup";

afterEach(() => {
  for (const fight of FIGHT_KINDS.toReversed()) {
    chooseFight(fight);
    resetSetup();
  }
});

describe("the screens of a fight", () => {
  it("reads back what it kept, in its order", () => {
    const setup = {
      pages: ["radar", "tactical"],
      panes: ["radar", "defence"],
      smallPage: "weapons",
      scaleMeters: 160_000,
    };
    const kept = {
      dogfight: setup,
      bvr: { ...setup, pages: ["lights"] },
      guns: { ...setup, smallPage: "systems" },
    };

    expect(parseSetups(JSON.stringify(kept))).toEqual(kept);
  });

  it("reads what was kept before a screen could be split", () => {
    const old = {
      pages: ["radar", "tactical"],
      smallPage: "weapons",
      scaleMeters: 160_000,
    };

    expect(parseSetups(JSON.stringify({ bvr: old })).bvr).toEqual({
      ...old,
      panes: [],
    });
  });

  it("splits for no page alone, none of the ground's and three at most", () => {
    const panesOf = (panes: unknown) =>
      parseSetups(JSON.stringify({ bvr: { panes } })).bvr.panes;

    expect(panesOf(["radar"])).toEqual([]);
    expect(panesOf(["radar", "home", "radar"])).toEqual([]);
    expect(panesOf("radar")).toEqual([]);
    expect(panesOf(["radar", "defence", "stores", "lights"])).toEqual([
      "radar",
      "defence",
      "stores",
    ]);
  });

  it("starts as built from nothing, or from what is not its own", () => {
    for (const text of [
      null,
      "{",
      "null",
      "7",
      '{"bvr":null,"dogfight":4}',
      '{"bvr":{"pages":["dogfight"],"smallPage":7,"scaleMeters":-1}}',
    ]) {
      expect(parseSetups(text)).toEqual(FIRST_SETUPS);
    }
  });

  it("drops a page that is not one, or comes twice", () => {
    const { bvr } = parseSetups(
      '{"bvr":{"pages":["lights","moon","lights","radar"]}}',
    );

    expect(bvr.pages).toEqual(["lights", "radar"]);
  });
});

describe("the tabs of a fight", () => {
  it("puts a page that comes back after the others", () => {
    togglePage("tactical");
    togglePage("tactical");

    expect(screenSetup().pages[0]).toBe("radar");
    expect(screenSetup().pages.at(-1)).toBe("tactical");
  });

  it("never leaves the screen without a page", () => {
    for (const page of screenSetup().pages) togglePage(page);

    expect(screenSetup().pages).toHaveLength(1);
  });

  it("keeps the two fights apart", () => {
    const { bvr } = FIRST_SETUPS;

    togglePage("lights");
    nextScale();
    chooseFight("bvr");

    expect(screenSetup()).toEqual(bvr);
  });
});
