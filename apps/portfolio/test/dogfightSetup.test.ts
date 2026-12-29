import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage, type SetupPart, useBoard } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { useNotices } from "@/dogfight/notices/useNotices";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  SIDEWAYS_ROOM,
  WORN_ROOM,
} from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

const PARTS: readonly SetupPart[] = ["general", "sound", "view", "helmet"];
const notices = { choose: vi.fn(), turnOff: vi.fn(), turnOn: vi.fn() };
const dogfight = { notices } as unknown as Dogfight;
let canPoint = true;

type Shape = "wide" | "upright" | "sideways" | "worn";

const read = (shape: Shape) =>
  toBoard(
    readBoard({
      dogfight,
      isCompact: shape === "upright" || shape === "sideways",
      isSideways: shape === "sideways",
      isWorn: shape === "worn",
      layout: null,
    }),
  );
const cardsOn = (shape: Shape) =>
  read(shape).groups.flatMap(({ keys }) => keys);

beforeEach(() => {
  canPoint = true;
  vi.clearAllMocks();
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("document", { fullscreenEnabled: true });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(any-pointer: fine)" && canPoint,
  }));
  vi.stubGlobal("AudioContext", vi.fn());
  useDogfight.setState({
    ...useDogfight.getInitialState(),
    pilot: { callsign: "Cobalt Tempest 35" } as never,
  });
  openPage("setup");
});
afterEach(() => {
  useNotices.setState(useNotices.getInitialState());
  vi.unstubAllGlobals();
});

describe("the set-up on the menu", () => {
  it.each(["on", "off", "blocked", "needsHomeScreen", "failed"] as const)(
    "has a card with a picture for each setting, while notices are %s",
    (status) => {
      useNotices.setState({ status });
      for (const setup of PARTS) {
        useBoard.setState({ setup });
        expectToFit(read("wide"), FLYING_ROOM);
        expectToFit(read("upright"), COMPACT_ROOM);
        expectToFit(read("sideways"), SIDEWAYS_ROOM);
        expectToFit(read("worn"), WORN_ROOM);
        // One under the other on a phone, which has room to say how it stands
        expect(read("upright").groups[0]?.columns).toBe(1);
        for (const shape of ["wide", "worn"] as const) {
          expect(cardsOn(shape).every(({ picture }) => picture)).toBe(true);
        }
      }
    },
  );

  it("shows how fast the mouse is, and has none of it without one", () => {
    const levelOf = (id: string) =>
      cardsOn("wide").find((key) => key.id === id)?.level;

    pressKey(dogfight, "setup-view");

    const before = levelOf("faster")!;

    pressKey(dogfight, "faster");
    expect(levelOf("faster")).toBeGreaterThan(before);

    canPoint = false;
    expect(cardsOn("upright").map(({ id }) => id)).toEqual([
      "isLookUpInverted",
      "isLookAsideInverted",
    ]);
  });

  it("tells of fights less often by each press, and then no more", () => {
    useNotices.setState({ status: "on", frequency: "hourly" });
    pressKey(dogfight, "notices");
    expect(notices.choose).toHaveBeenCalledWith("daily");

    useNotices.setState({ frequency: "daily" });
    pressKey(dogfight, "notices");
    expect(notices.turnOff).toHaveBeenCalledOnce();
  });

  it("leads to the maps' notices and back", () => {
    pressKey(dogfight, "credits");
    expect(read("wide").lines.join(" ")).toMatch(/Copernicus.*IGN/);
    pressKey(dogfight, "back");
    expect(read("wide").title).toBe("Setup");
  });
});
