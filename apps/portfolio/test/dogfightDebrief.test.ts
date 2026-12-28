import { afterEach, describe, expect, it, vi } from "vitest";
import { readDebrief } from "@/dogfight/board/pages/debrief";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import type { ListedFlight } from "@/dogfight/flights/flight";

const FLOWN = { key: "local-1", opponent: "Ace" } as ListedFlight;

const readKeys = (ending: string): readonly string[] => {
  const dogfight = {
    combat: { downed: 0 },
    flights: { last: FLOWN },
  } as unknown as Dogfight;

  useDogfight.setState({
    mode: "training",
    stage: "debrief",
    result: { score: "won", ending, rating: null } as never,
    lastWish: { type: "train", skill: "ace" },
  });

  return readDebrief({
    dogfight,
    isCompact: false,
    isSideways: false,
    isWorn: false,
    layout: null,
  }).groups.flatMap(({ keys }) => keys.map(({ id }) => id));
};

const giveEncoder = (): void => {
  vi.stubGlobal("VideoEncoder", {});
  vi.stubGlobal("OfflineAudioContext", {});
};

afterEach(() => {
  vi.unstubAllGlobals();
  useDogfight.setState(useDogfight.getInitialState());
});

describe("a clip after a fight", () => {
  it("is offered once a jet was lost", () => {
    giveEncoder();

    expect(readKeys("shotDown")).toContain("share-clip");
    expect(readKeys("forfeited")).not.toContain("share-clip");
  });

  it("is not offered where no video can be written", () => {
    expect(readKeys("shotDown")).not.toContain("share-clip");
  });
});
