import { afterEach, describe, expect, it, vi } from "vitest";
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

afterEach(() => vi.unstubAllGlobals());

describe("a fight that is found from the hangar", () => {
  it("is shown at once, and leads back to the menu on the jet's screen", () => {
    const heard = openHangar();

    hearStatus(FIGHT);
    expect(useDeck.getState().view).toBe("flight");
    expect(heard.at(-1)).toEqual({ type: "view", view: "flight" });

    hearStatus(LOBBY);
    expect(useDeck.getState().view).toBe("rest");
    expect(location.pathname).toBe("/cockpit");
    expect(useCockpit.getState().page).toBe("dogfight");
  });

  it("is gone with the page that flew it", () => {
    const heard = openHangar();

    hearStatus(FIGHT);
    hearHello((message) => heard.push(message));
    expect(useDeck.getState().view).toBe("rest");
    expect(location.pathname).toBe("/cockpit");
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

  it("leads back to the jet's own pages", () => {
    openHangar();
    useCockpit.setState({ page: "dogfight" });
    pressBoard("leave-menu");
    expect(useCockpit.getState().page).toBe("overview");
  });

  it("is passed on by its name where only the dogfight knows it", () => {
    const heard = openHangar();

    pressBoard("tab-keys");
    expect(heard.at(-1)).toEqual({ type: "press", id: "tab-keys" });
  });
});
