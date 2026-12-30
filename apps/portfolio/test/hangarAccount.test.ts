import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAccount } from "../src/account/useAccount";
import { useControllers } from "../src/deck/controllers";
import { LIGHTS_OUT_SECONDS } from "../src/deck/hangarLight";
import type { Board } from "../src/deck/board";
import { resetDeck, useDeck } from "../src/deck/useDeck";
import { readWornAccount, useWornAccount } from "../src/deck/wornAccount";
import { useHeadset } from "../src/headset/useHeadset";
import { dogfightPage } from "../src/jet/cockpit/pages/dogfight";
import { homePage } from "../src/jet/cockpit/pages/home";
import type { Page } from "../src/jet/cockpit/tile";
import { WORN_ROOM } from "../src/jet/cockpit/pages/boardLayout";
import { useCockpit } from "../src/jet/cockpit/useCockpit";
import { expectToFit } from "./expectToFit";

const assign = vi.fn();

const press = (page: Page, id: string): void =>
  page
    .tiles()
    .find((tile) => tile.id === id)!
    .activate();
const idsShown = (): readonly string[] =>
  dogfightPage.tiles().map(({ id }) => id);

beforeEach(() => {
  vi.useFakeTimers();
  assign.mockClear();
  vi.stubGlobal("location", { pathname: "/", assign });
  vi.stubGlobal("history", { pushState: () => {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("navigator", { userAgent: "" });
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
  resetDeck();
  useCockpit.setState({ page: "home" });
});
afterEach(() => {
  resetDeck();
  useHeadset.setState(useHeadset.getInitialState());
  useAccount.setState(useAccount.getInitialState());
  useWornAccount.setState(useWornAccount.getInitialState());
  useControllers.setState({ shown: null });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The page in the headset, with what every board has. */
const wornBoard = (): Board => ({
  progress: null,
  hero: null,
  tabs: [],
  entries: [],
  pilots: [],
  listens: null,
  isCompact: false,
  isSideways: false,
  isWorn: true,
  ...readWornAccount(),
});

describe("the account, from the first page of the parked jet", () => {
  it("is asked of the dogfight's menu, even before that is there", () => {
    press(homePage, "account");

    expect(useCockpit.getState().page).toBe("dogfight");
    expect(useDeck.getState()).toMatchObject({
      isLoaded: true,
      missed: "tab-account",
    });
  });

  it("is asked of it on a headset too, which stays on the page", () => {
    vi.stubGlobal("navigator", { userAgent: "OculusBrowser/41", xr: {} });
    press(homePage, "account");
    vi.advanceTimersByTime(LIGHTS_OUT_SECONDS * 1000);

    expect(assign).not.toHaveBeenCalled();
    expect(useDeck.getState().missed).toBe("tab-account");
  });

  it("stays in VR, with a code to type where one is signed in", () => {
    useHeadset.setState({ isOpen: true });
    press(homePage, "account");
    useAccount.setState({ status: "signedOut" });

    expect(assign).not.toHaveBeenCalled();
    expect(idsShown()).toEqual(["account-shut", "account-show-code"]);

    useAccount.setState({ link: "ABCDEFGH" });
    press(dogfightPage, "account-shut");
    expect(useAccount.getState().link).toBeNull();
    press(dogfightPage, "account-shut");
    expect(idsShown()).toContain("tab-account");
  });

  it.each(["none", "unreachable", "signedOut", null] as const)(
    "fits in a headset while it is %s",
    (status) => {
      const text = "The server does not answer. Try again in a moment.";

      useAccount.setState({ status, word: { text, isTrouble: true } });
      expectToFit(wornBoard(), WORN_ROOM);
      useAccount.setState({ link: "ABCDEFGH" });
      expectToFit(wornBoard(), WORN_ROOM);
    },
  );
});
