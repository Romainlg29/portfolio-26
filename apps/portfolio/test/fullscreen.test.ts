import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canFullscreen,
  needsHomeScreen,
  toggleFullscreen,
} from "@/shell/fullscreen";

const PHONE = { userAgent: "a phone", maxTouchPoints: 5 };

/** A browser that shows a page, by itself unless there is one round it. */
const open = (page: object, browser: object = PHONE, parent?: object) => {
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { parent: parent ?? { document: page } });
  vi.stubGlobal("navigator", browser);
};

/** A page with the standard's names, which goes fullscreen as it is asked. */
const createPage = () => {
  const page = {
    fullscreenEnabled: true,
    fullscreenElement: null as object | null,
    exitFullscreen: vi.fn(() => {
      page.fullscreenElement = null;

      return Promise.resolve();
    }),
    documentElement: {
      requestFullscreen: vi.fn(() => {
        page.fullscreenElement = page.documentElement;

        return Promise.resolve();
      }),
    },
  };

  return page;
};

afterEach(() => vi.unstubAllGlobals());

describe("the page in fullscreen", () => {
  it("takes all of the page, and gives the screen back", async () => {
    const page = createPage();

    open(page);
    expect(canFullscreen()).toBe(true);

    await toggleFullscreen();
    expect(page.fullscreenElement).toBe(page.documentElement);

    await toggleFullscreen();
    expect(page.fullscreenElement).toBeNull();
  });

  it("goes by the older names of an iPad", async () => {
    const page = {
      webkitFullscreenEnabled: true,
      webkitFullscreenElement: null as object | null,
      webkitExitFullscreen: () => {
        page.webkitFullscreenElement = null;
      },
      documentElement: {
        webkitRequestFullscreen: () => {
          page.webkitFullscreenElement = page.documentElement;
        },
      },
    };

    open(page);
    expect(canFullscreen()).toBe(true);

    await toggleFullscreen();
    expect(page.webkitFullscreenElement).toBe(page.documentElement);

    await toggleFullscreen();
    expect(page.webkitFullscreenElement).toBeNull();
  });

  it("is not offered in a headset", () => {
    open(createPage(), { userAgent: "OculusBrowser/41", xr: {} });

    expect(canFullscreen()).toBe(false);
  });
});

describe("the page that goes fullscreen", () => {
  it("is the hangar's when the fight is in its frame", async () => {
    const hangar = createPage();
    const fight = createPage();

    open(fight, PHONE, { document: hangar });
    await toggleFullscreen();

    expect(hangar.fullscreenElement).toBe(hangar.documentElement);
    expect(fight.fullscreenElement).toBeNull();
  });

  it("is its own in the frame of another site", async () => {
    const page = createPage();
    const stranger = {
      get document(): never {
        throw new Error("Blocked a frame from another origin");
      },
    };

    open(page, PHONE, stranger);
    await toggleFullscreen();

    expect(page.fullscreenElement).toBe(page.documentElement);
  });

  it("takes a refusal quietly", async () => {
    const page = createPage();

    page.documentElement.requestFullscreen.mockRejectedValue(
      new TypeError("Permissions check failed"),
    );
    open(page);

    await expect(toggleFullscreen()).resolves.toBeUndefined();
    expect(page.fullscreenElement).toBeNull();
  });
});

describe("a browser that keeps its bars", () => {
  const isSent = (more: object, page: object = {}): boolean => {
    open(page, { ...PHONE, ...more });

    return needsHomeScreen();
  };

  it("sends an iPhone to its Home Screen, unless it comes from there", () => {
    expect(isSent({ standalone: false })).toBe(true);
    expect(isSent({ standalone: true })).toBe(false);
  });

  it("says nothing where that is of no use", () => {
    expect(isSent({})).toBe(false);
    expect(isSent({ standalone: false, maxTouchPoints: 0 })).toBe(false);
    expect(isSent({ standalone: false }, createPage())).toBe(false);
  });
});
