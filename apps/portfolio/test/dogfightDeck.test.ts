import { beforeEach, describe, expect, it } from "vitest";
import {
  type FrameStatus,
  type HangarMessage,
  readWish,
  writeWish,
} from "../src/deck/protocol";
import { hearHello, hearStatus, resetDeck, useDeck } from "../src/deck/useDeck";

const LOBBY: FrameStatus = {
  isReady: true,
  stage: "lobby",
  isOnline: true,
  queueSeconds: null,
  inviteCode: null,
  refusal: null,
  callsign: null,
  wish: null,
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

describe("a fight that is found from the hangar", () => {
  const heard: HangarMessage[] = [];

  beforeEach(() => {
    resetDeck();
    heard.length = 0;
    hearHello((message) => heard.push(message));
  });

  it("is shown at once, and leads back to the menu", () => {
    hearStatus(FIGHT);
    expect(useDeck.getState().view).toBe("flight");
    expect(heard.at(-1)).toEqual({ type: "view", view: "flight" });

    hearStatus(LOBBY);
    expect(useDeck.getState().view).toBe("menu");
  });

  it("is gone with the page that flew it", () => {
    hearStatus(FIGHT);
    hearHello((message) => heard.push(message));
    expect(useDeck.getState().view).toBe("menu");
  });
});
