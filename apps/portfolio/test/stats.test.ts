import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { answerKindOf, answerTo } from "@/jet/cockpit/dataEntry/codes";
import { FrameTimes } from "@/stats/FrameTimes";

const timesOf = (frames: readonly number[]): FrameTimes => {
  const times = new FrameTimes();

  for (const milliseconds of frames) times.add(milliseconds);

  return times;
};

describe("the frames of a visit", () => {
  it("are told by their mean, their slowest hundredth and their worst", () => {
    const steady = Array.from({ length: 198 }, () => 10);

    expect(timesOf([...steady, 50, 100]).read()).toEqual({
      frames: 200,
      seconds: 2.1,
      fps: 94,
      fpsLow: 20,
      worstMilliseconds: 100,
      longPercent: 1,
    });
  });

  it("say nothing when there are too few, or none after they are cleared", () => {
    const times = timesOf(Array.from({ length: 80 }, () => 16.7));

    expect(timesOf([16, 17]).read()).toBeNull();
    expect(times.read()?.fps).toBe(60);
    times.clear();
    expect(times.read()).toBeNull();
  });

  it("can be longer than any it counts apart", () => {
    const summary = timesOf(Array.from({ length: 60 }, () => 4000)).read();

    expect(summary?.worstMilliseconds).toBe(4000);
    expect(summary?.longPercent).toBe(100);
  });
});

describe("what is recorded", () => {
  const event = vi.fn<(name: string, properties: object) => void>();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubGlobal("window", {});
    event.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("waits for the analytics, and keeps its order", async () => {
    const { record } = await import("@/stats/record");

    record("first");
    record("second", { place: "desk" });
    vi.stubGlobal("window", { rybbit: { event } });
    vi.advanceTimersByTime(1000);

    expect(event.mock.calls).toEqual([
      ["first", {}],
      ["second", { place: "desk" }],
    ]);
  });

  it("is dropped when the analytics are blocked", async () => {
    const { record } = await import("@/stats/record");

    record("lost");
    vi.advanceTimersByTime(60_000);

    expect(vi.getTimerCount()).toBe(0);
  });

  it("ends for a kind that never does, and not for the others", async () => {
    const { record } = await import("@/stats/record");

    vi.stubGlobal("window", { rybbit: { event } });
    for (let i = 0; i < 1000; i += 1) record("again");
    event.mockClear();
    record("again");
    record("visit-summary");

    expect(event.mock.calls).toEqual([["visit-summary", {}]]);
  });

  it("never has the line typed on the keypad, only its kind", () => {
    expect(answerKindOf(answerTo("1964").words)).toBe("1964");
    expect(answerKindOf(answerTo("045-60").words)).toBe("steerpoint");
    expect(answerKindOf(answerTo("555").words)).toBe("other");
  });
});
