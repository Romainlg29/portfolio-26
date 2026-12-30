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
import { Handover, handover } from "../src/headset/handover";
import { useHeadset } from "../src/headset/useHeadset";
import type { WornSession } from "../src/headset/WornSession";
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

/** A page that a headset can show, and whether it does. */
const createWearer = (canDraw = true) => {
  const page = new Handover();
  const worn = {
    session: null as XRSession | null,
    get isOpen() {
      return this.session !== null;
    },
    give() {
      const { session } = this;

      this.session = null;

      return session;
    },
    enter(session: XRSession) {
      this.session = session;

      return Promise.resolve();
    },
    isDrawing() {
      if (!canDraw) this.session = null;

      return Promise.resolve(canDraw);
    },
  };

  return { page, worn, offered: worn as unknown as WornSession };
};

/** The hangar as a headset shows it, with the fight ready in its frame. */
const wearHangar = (canFrameDraw = true) => {
  const heard = openHangar();
  const hangar = createWearer();
  const framed = createWearer(canFrameDraw);
  const session = new EventTarget() as unknown as XRSession;

  vi.stubGlobal("navigator", { userAgent: "OculusBrowser/41", xr: {} });
  hangar.worn.session = session;
  handover.offer(hangar.offered);
  framed.page.offer(framed.offered);
  handover.findFramed = () => framed.page;
  useHeadset.setState({ isOpen: true });

  return { heard, session, hangar: hangar.worn, framed: framed.worn };
};

const waitForHeadset = (): Promise<unknown> =>
  vi.advanceTimersByTimeAsync(LIGHTS_OUT_SECONDS * 1000);

describe("a fight asked for on a headset", () => {
  afterEach(() => {
    handover.findFramed = null;
    useHeadset.setState({ isOpen: false });
  });

  it("has the same session go to the fight, and come back with its end", async () => {
    const { heard, session, hangar, framed } = wearHangar();

    pressBoard("ask-ace");
    expect(heard.at(-1)).toMatchObject({ type: "ask" });
    hearStatus(FIGHT);
    expect(hangar.session).toBe(session);

    await waitForHeadset();
    expect(framed.session).toBe(session);
    expect(hangar.session).toBeNull();
    expect(useDeck.getState().view).toBe("flight");

    hearStatus(LOBBY);
    expect(hangar.session).toBe(session);
    expect(framed.session).toBeNull();
    expect(useDeck.getState().view).toBe("rest");
  });

  it("comes back at once if the fight is over while it is passed on", async () => {
    const { session, hangar } = wearHangar();

    hearStatus(FIGHT);
    vi.advanceTimersByTime(LIGHTS_OUT_SECONDS * 1000);
    hearStatus(LOBBY);
    await waitForHeadset();

    expect(hangar.session).toBe(session);
    expect(useDeck.getState()).toMatchObject({
      view: "rest",
      isLeaving: false,
    });
  });

  it("comes back if the fight's page is gone and opens anew", async () => {
    const { session, hangar, framed } = wearHangar();

    hearStatus(FIGHT);
    await waitForHeadset();
    framed.session = null;
    hearHello(() => {});

    expect(hangar.session).toBe(session);
  });

  // The last one: a visit remembers it
  it("goes to its own page once a headset went dark on the way", async () => {
    const goTo = vi.fn<(address: string) => void>();

    wearHangar(false);
    hearStatus(FIGHT);
    await waitForHeadset();
    expect(useDeck.getState().view).toBe("flight");

    hearStatus(LOBBY);
    useHeadset.setState({ isOpen: false });
    vi.stubGlobal("location", { pathname: "/cockpit", assign: goTo });
    pressBoard("ask-bvr-ace");
    pressBoard("ask-ace");
    expect(goTo).not.toHaveBeenCalled();

    waitForDark();
    expect(goTo.mock.calls).toEqual([["/dogfight/?wish=bvr-ace"]]);
  });
});
