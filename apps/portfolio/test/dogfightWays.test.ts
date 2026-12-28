import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Board } from "@/deck/board";
import { hearOnBoard } from "@/dogfight/board/hearOnBoard";
import { pressKey } from "@/dogfight/board/pressKey";
import { readBoard, toBoard } from "@/dogfight/board/readBoard";
import { openPage } from "@/dogfight/board/useBoard";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useControls } from "@/dogfight/input/useControls";
import {
  COMPACT_ROOM,
  FLYING_ROOM,
  layOutBoard,
  SIDEWAYS_ROOM,
} from "@/jet/cockpit/pages/boardLayout";

const dogfight = {} as Dogfight;

const read = (isCompact: boolean): Board =>
  toBoard(
    readBoard({
      dogfight,
      isCompact,
      isSideways: false,
      isWorn: false,
      layout: null,
    }),
  );

/** Every key ends above the bottom of the screen, and can be read. */
const expectToFit = (): void => {
  for (const room of [FLYING_ROOM, COMPACT_ROOM, SIDEWAYS_ROOM]) {
    const { keys } = layOutBoard(read(room !== FLYING_ROOM), room);

    for (const { key, box } of keys) {
      expect(box.height, key.id).toBeGreaterThan(15);
      expect(box.y + box.height, key.id).toBeLessThan(
        room.y + room.height + 0.01,
      );
    }
  }
};

beforeEach(() => {
  vi.stubGlobal("navigator", { userAgent: "", maxTouchPoints: 0 });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  useControls.getState().reset();
});
afterEach(() => vi.unstubAllGlobals());

describe("how a key works, on the menu", () => {
  const nameKeys = (): readonly string[] =>
    read(false).groups.flatMap(({ keys }) => keys.map(({ name }) => name));

  it("is while it is held, or until it is pressed again", () => {
    openPage("keys");
    pressKey(dogfight, "section-fighting");
    pressKey(dogfight, "command-watchMissile");
    expectToFit();
    expect(useControls.getState().ways.watchMissile).toBe("hold");
    pressKey(dogfight, "way-toggle");
    expect(useControls.getState().ways.watchMissile).toBe("toggle");

    openPage("keys");
    pressKey(dogfight, "section-fighting");
    pressKey(dogfight, "command-launch");
    expect(nameKeys()).not.toContain("While held");
  });

  it("is made a long press, and a short one again", () => {
    openPage("keys");
    pressKey(dogfight, "section-fighting");
    pressKey(dogfight, "command-launch");
    pressKey(dogfight, "binding-0");
    expectToFit();
    pressKey(dogfight, "long-press");
    expect(useControls.getState().bindings.launch[0]).toBe("Long+Enter");
    expect(nameKeys()).toContain("Long Enter");

    pressKey(dogfight, "binding-0");
    pressKey(dogfight, "long-press");
    expect(useControls.getState().bindings.launch[0]).toBe("Enter");
  });

  it("is a long press from the start, where that is chosen first", () => {
    openPage("keys");
    pressKey(dogfight, "section-fighting");
    pressKey(dogfight, "command-watchMissile");
    pressKey(dogfight, "add-binding");
    pressKey(dogfight, "long-press");
    hearOnBoard(dogfight, { code: "KeyV", text: "v" });
    expect(useControls.getState().bindings.watchMissile).toEqual([
      "KeyO",
      "Long+KeyV",
    ]);
  });
});
