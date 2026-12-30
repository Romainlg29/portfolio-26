import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hangarLight, LIGHTS_OUT_SECONDS } from "../src/deck/hangarLight";
import {
  type FrameStatus,
  type HangarMessage,
  readWish,
  writeWish,
} from "../src/deck/protocol";
import {
  hearHello,
  hearStatus,
  pressBoard,
  resetDeck,
  useDeck,
} from "../src/deck/useDeck";
import { useCockpit } from "../src/jet/cockpit/useCockpit";

const LOBBY: FrameStatus = {
  isReady: true,
  stage: "lobby",
  isOnline: true,
  queueSeconds: null,
  inviteCode: null,
  refusal: null,
  callsign: null,
  wish: null,
  board: null,
};
const FIGHT: FrameStatus = { ...LOBBY, stage: "fight" };

describe("a wish carried in the dogfight's address", () => {
  it.each([
    { type: "queue" },
    { type: "host" },
    { type: "queue", battle: "bvr" },
    { type: "train", skill: "ace", battle: "bvr" },
    { type: "train", skill: "veteran" },
    { type: "train", skill: "veteran", battle: "bvr" },
    { type: "queue", battle: "guns" },
    { type: "train", skill: "ace", battle: "guns" },
    { type: "playground", drill: "drones" },
  ] as const)("comes back as it went: $type", (wish) => {
    expect(readWish(writeWish(wish))).toEqual(wish);
  });

  it("carries no invitation's code, and takes no other word", () => {
    expect(writeWish({ type: "join", code: "ABCD" })).toBeNull();
    expect(readWish("join")).toBeNull();
    expect(readWish(null)).toBeNull();
    expect(readWish("bvr-")).toBeNull();
    expect(readWish("bvr-drones")).toBeNull();
    expect(readWish("guns-")).toBeNull();
    expect(readWish("guns-drones")).toBeNull();
  });
});

/** The hangar, and what its frame is told. */
const openHangar = (): HangarMessage[] => {
  const heard: HangarMessage[] = [];
  const goTo = (_state: null, _title: string, path: string): void => {
    vi.stubGlobal("location", { pathname: path });
  };

  vi.stubGlobal("location", { pathname: "/" });
  vi.stubGlobal("history", { pushState: goTo });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("navigator", { userAgent: "" });
  resetDeck();
  useCockpit.setState({ page: "overview" });
  hearHello((message) => heard.push(message));

  return heard;
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  resetDeck();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const waitForDark = (): void =>
  void vi.advanceTimersByTime(LIGHTS_OUT_SECONDS * 1000);

describe("a fight that is found from the hangar", () => {
  it("is shown once the hangar is dark, and leads back to a lit one", () => {
    const heard = openHangar();

    hearStatus(FIGHT);
    expect(useDeck.getState().view).toBe("rest");
    expect(hangarLight.goal).toBe(0);

    waitForDark();
    expect(useDeck.getState().view).toBe("flight");
    expect(heard.at(-1)).toEqual({ type: "view", view: "flight" });
    // Its picture stands still by now, however far it had come
    expect(hangarLight.share).toBe(0);

    hearStatus(LOBBY);
    expect(useDeck.getState()).toMatchObject({
      view: "rest",
      isLeaving: false,
    });
    expect(hangarLight.goal).toBe(1);
    expect(location.pathname).toBe("/cockpit");
    expect(useCockpit.getState().page).toBe("dogfight");
  });

  it("is waited for in the dark until there is a picture of it", () => {
    openHangar();
    hearStatus({ ...FIGHT, isReady: false });
    waitForDark();
    expect(useDeck.getState().view).toBe("rest");

    hearStatus(FIGHT);
    expect(useDeck.getState().view).toBe("flight");
  });

  it("brings the light back if it is gone before it was shown", () => {
    openHangar();
    hearStatus(FIGHT);
    hearStatus(LOBBY);
    waitForDark();
    expect(useDeck.getState()).toMatchObject({
      view: "rest",
      isLeaving: false,
    });
    expect(hangarLight.goal).toBe(1);
  });

  it("is gone with the page that flew it", () => {
    const heard = openHangar();

    hearStatus(FIGHT);
    waitForDark();
    hearHello((message) => heard.push(message));
    expect(useDeck.getState()).toMatchObject({
      view: "rest",
      isLeaving: false,
    });
    expect(location.pathname).toBe("/cockpit");
  });
});

describe("a fight asked for on a phone", () => {
  it("is asked for in the hangar's own page", () => {
    const heard = openHangar();
    const goTo = vi.fn<(address: string) => void>();

    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    vi.stubGlobal("location", { pathname: "/cockpit", assign: goTo });
    pressBoard("ask-ace");
    waitForDark();

    expect(heard.at(-1)).toMatchObject({ type: "ask" });
    expect(goTo).not.toHaveBeenCalled();
  });
});

describe("a fight asked for on a headset", () => {
  it("goes to its own page once, and only in the dark", () => {
    const goTo = vi.fn<(address: string) => void>();

    openHangar();
    vi.stubGlobal("navigator", { userAgent: "OculusBrowser/41", xr: {} });
    vi.stubGlobal("location", { pathname: "/cockpit", assign: goTo });
    pressBoard("ask-bvr-ace");
    pressBoard("ask-ace");
    expect(goTo).not.toHaveBeenCalled();

    waitForDark();
    expect(goTo.mock.calls).toEqual([["/dogfight/?wish=bvr-ace"]]);
  });
});

describe("a key on the jet's screen in the hangar", () => {
  it("asks for its fight, and takes it back", () => {
    const heard = openHangar();

    pressBoard("ask-bvr-queue");
    expect(heard.at(-1)).toEqual({
      type: "ask",
      wish: { type: "queue", battle: "bvr" },
    });

    pressBoard("cancel");
    expect(heard.at(-1)).toEqual({ type: "cancel" });
    expect(useDeck.getState().asked).toBeNull();
  });

  it("is kept for a frame that is not there yet, with the step", () => {
    const heard: HangarMessage[] = [];

    openHangar();
    resetDeck();
    pressBoard("step-people");
    pressBoard("join");
    hearHello((message) => heard.push(message));
    expect(heard.slice(-2)).toEqual([
      { type: "press", id: "step-people" },
      { type: "press", id: "join" },
    ]);
    expect(useDeck.getState().missed).toBeNull();
  });

  it("leads back to the jet's first page", () => {
    openHangar();
    useCockpit.setState({ page: "dogfight" });
    pressBoard("leave-menu");
    expect(useCockpit.getState().page).toBe("home");
  });

  it("is passed on by its name where only the dogfight knows it", () => {
    const heard = openHangar();

    pressBoard("tab-keys");
    expect(heard.at(-1)).toEqual({ type: "press", id: "tab-keys" });
  });
});
