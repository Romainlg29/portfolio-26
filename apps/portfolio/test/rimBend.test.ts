import { describe, expect, it } from "vitest";
import { rimBend } from "@/shell/rimBend";

const WIDTH = 120;
const HEIGHT = 44;
const STILL = 128;

const pixels = rimBend(WIDTH, HEIGHT, 999);
const at = (x: number, y: number) => {
  const start = (y * WIDTH + x) * 4;

  return { across: pixels[start]!, down: pixels[start + 1]! };
};

describe("the bend of a pill of glass", () => {
  it("leaves the middle as it is, for what is behind it to be recognised", () => {
    expect(at(60, 22)).toEqual({ across: STILL, down: STILL });
  });

  it("shows at each side what is further in", () => {
    expect(at(0, 22).across).toBeGreaterThan(200);
    expect(at(119, 22).across).toBeLessThan(56);
    expect(at(60, 0).down).toBeGreaterThan(200);
    expect(at(60, 43).down).toBeLessThan(56);
  });

  it("is stronger nearer to the edge", () => {
    expect(at(60, 1).down).toBeGreaterThan(at(60, 5).down);
    expect(at(60, 5).down).toBeGreaterThan(at(60, 9).down);
  });
});
