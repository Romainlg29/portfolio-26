import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FrameRun } from "@/scene/FrameRun";

let now = 0;
let asked: FrameRequestCallback[] = [];

/** The screen's next frame, in which the page draws or not. */
const step = (milliseconds: number, draw?: () => number): number => {
  now += milliseconds;

  const due = asked;

  asked = [];
  for (const call of due) call(now);

  return draw?.() ?? 0;
};

beforeEach(() => {
  now = 1000;
  asked = [];
  vi.stubGlobal("document", {
    timeline: {
      get currentTime() {
        return now;
      },
    },
  });
  vi.stubGlobal("requestAnimationFrame", (call: FrameRequestCallback) =>
    asked.push(call),
  );
});

afterEach(() => vi.unstubAllGlobals());

it("times frames that follow each other, however late", () => {
  const run = new FrameRun();
  const draw = () => run.next();

  step(16, draw);
  expect(step(16, draw)).toBe(16);
  expect(step(40, draw)).toBe(40);
});

it("takes no pause for a late frame", () => {
  const run = new FrameRun();
  const draw = () => run.next();

  step(16, draw);
  step(16);
  step(16);
  expect(step(16, draw)).toBe(0);
  expect(step(16, draw)).toBe(16);
});
