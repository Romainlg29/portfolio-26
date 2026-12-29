import { beforeEach, expect, it, vi } from "vitest";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useDogfight } from "@/dogfight/combat/useDogfight";
import { COMPACT_ROOM, WORN_ROOM } from "@/jet/cockpit/pages/boardLayout";
import { expectToFit } from "./expectToFit";

const read = (isWorn: boolean) => {
  const board = toBoard(
    readBoard({
      dogfight: {} as Dogfight,
      isCompact: !isWorn,
      isSideways: false,
      isWorn,
      layout: null,
    }),
  );

  expectToFit(board, isWorn ? WORN_ROOM : COMPACT_ROOM);

  return board.tabs.map(({ id }) => id);
};

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("document", { fullscreenEnabled: true });
  vi.stubGlobal("window", { parent: { document } });
  vi.stubGlobal("AudioContext", vi.fn());
  useDogfight.setState(useDogfight.getInitialState());
  openPage("setup");
});

it("shows the way to the account only where the server has any", () => {
  expect(read(false)).not.toContain("account");

  for (const account of ["signedOut", "signedIn"] as const) {
    useDogfight.setState({ account });
    expect(read(false)).toContain("account");
    // Its page is none for a headset
    expect(read(true)).not.toContain("account");
  }
});
