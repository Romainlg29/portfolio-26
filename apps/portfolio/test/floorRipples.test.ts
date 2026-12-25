import { describe, expect, it } from "vitest";
import { createRipples } from "@/hangar/FloorRipples";

const CHANNELS = 4;

const readTile = () => {
  const { data, width } = createRipples().image as {
    data: Uint8Array;
    width: number;
  };

  return { data, width };
};

/** The largest step between two texels side by side, in a column of them. */
const stepAt = (column: number, channel: number): number => {
  const { data, width } = readTile();
  const next = (column + 1) % width;
  let largest = 0;

  for (let row = 0; row < width; row += 1) {
    const here = data[(row * width + column) * CHANNELS + channel]!;
    const there = data[(row * width + next) * CHANNELS + channel]!;

    largest = Math.max(largest, Math.abs(here - there));
  }

  return largest;
};

describe("the floor's ripples", () => {
  it("are waves far longer than a texel, across the tile's seam too", () => {
    const { width } = readTile();

    // A short wave folds a reflection over itself, which reads as gravel
    for (const column of [10, 100, width - 1]) {
      expect(stepAt(column, 0)).toBeLessThan(20);
      expect(stepAt(column, 1)).toBeLessThan(20);
    }
  });

  it("are the same at each visit", () => {
    expect(readTile().data).toEqual(readTile().data);
  });
});
