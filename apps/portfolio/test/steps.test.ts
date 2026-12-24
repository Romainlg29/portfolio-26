import { describe, expect, it, vi } from "vitest";
import { finish, inSlices, type Steps } from "@/scene/steps";

const counting = function* (until: number): Steps<number> {
  let count = 0;

  while (count < until) {
    count += 1;
    yield;
  }

  return count;
};

describe("work cut in steps", () => {
  it("comes to the same, at once or in slices", async () => {
    expect(finish(counting(5))).toBe(5);
    await expect(inSlices(counting(5))).resolves.toBe(5);
  });

  it("lets the page go on when a slice is over", async () => {
    // Each look at the clock is 5 ms later than the one before
    let now = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => {
      now += 5;

      return now;
    });
    let isDone = false;
    const work = inSlices(counting(20)).then(() => {
      isDone = true;
    });

    for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();

    expect(isDone).toBe(false);
    await work;
    expect(isDone).toBe(true);
    clock.mockRestore();
  });
});
