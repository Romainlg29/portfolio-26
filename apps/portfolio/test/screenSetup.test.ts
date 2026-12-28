import { afterEach, describe, expect, it } from "vitest";
import {
  FIRST_SETUP,
  parseSetup,
  resetSetup,
  togglePage,
  useScreenSetup,
} from "../src/jet/cockpit/screenSetup";

afterEach(resetSetup);

describe("the screens of a fight", () => {
  it("reads back what it kept, in its order", () => {
    const kept = {
      pages: ["radar", "tactical"],
      smallPage: "weapons",
      mapRangeMeters: 60,
    };

    expect(parseSetup(JSON.stringify(kept))).toEqual(kept);
  });

  it("starts as built from nothing, or from what is not its own", () => {
    expect(parseSetup(null)).toEqual(FIRST_SETUP);
    expect(parseSetup("{")).toEqual(FIRST_SETUP);
    expect(parseSetup("null")).toEqual(FIRST_SETUP);
    expect(
      parseSetup('{"pages":["dogfight"],"smallPage":7,"mapRangeMeters":-1}'),
    ).toEqual(FIRST_SETUP);
  });

  it("drops a page that is not one, or comes twice", () => {
    const { pages } = parseSetup('{"pages":["radar","moon","radar","lights"]}');

    expect(pages).toEqual(["radar", "lights"]);
  });

  it("puts a page that comes back after the others", () => {
    togglePage("tactical");
    togglePage("tactical");

    expect(useScreenSetup.getState().pages[0]).toBe("radar");
    expect(useScreenSetup.getState().pages.at(-1)).toBe("tactical");
  });

  it("never leaves the screen without a page", () => {
    for (const page of FIRST_SETUP.pages) togglePage(page);

    expect(useScreenSetup.getState().pages).toHaveLength(1);
  });
});
