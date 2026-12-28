import { beforeEach, describe, expect, it, vi } from "vitest";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { SeatHand } from "@/dogfight/seat/SeatHand";
import type { CockpitAim } from "@/jet/cockpit/CockpitAim";

const SIZE = { width: 844, height: 390 };
const UP = Math.tan((29 * Math.PI) / 180);
const TANGENTS = { across: (UP * SIZE.width) / SIZE.height, up: UP };
const MIDDLE = { x: SIZE.width / 2, y: SIZE.height / 2 };
const SKY = { x: 400, y: 10 };
const SECONDS = 10;
const STILL = { lookRight: 0, lookUp: 0, isZooming: false } as const;

const pressScreen = vi.fn<() => void>();

/** A screen fills the picture but for its top, touched at a share of it. */
const sitDown = (down: number, size = SIZE) => {
  const head = new HeadLook();
  const hand = new SeatHand(head);

  hand.reachInto({
    size,
    tangents: TANGENTS,
    reach: ({ y }: { y: number }) => ({
      control: null,
      point: y > 20 ? { across: 0.5, down } : null,
    }),
    regionAt: () => null,
    light: () => {},
    pressScreen,
  } as unknown as CockpitAim);

  return { head, hand };
};

/** How far up the head is turned once it is there, radians. */
const pitchOf = (head: HeadLook): number => {
  head.turn(STILL as never, head.attitude.clone(), null, SECONDS);

  return 2 * Math.asin(head.attitude.x);
};

beforeEach(() => pressScreen.mockClear());

describe("a finger on a screen of a small picture", () => {
  it("brings the screen near before it presses anything", () => {
    const { hand } = sitDown(0.5);

    hand.tap(MIDDLE);
    expect(hand.isLeantIn).toBe(true);
    expect(pressScreen).not.toHaveBeenCalled();

    hand.tap(MIDDLE);
    expect(pressScreen).toHaveBeenCalledOnce();
  });

  it("shows a low part of the screen lower than a high one", () => {
    const high = sitDown(0);
    const low = sitDown(1);

    high.hand.tap(MIDDLE);
    low.hand.tap(MIDDLE);

    // The head looks down for what is to be shown over the middle
    expect(pitchOf(high.head)).toBeLessThan(0);
    expect(pitchOf(low.head)).toBeGreaterThan(pitchOf(high.head));
  });

  it("puts the head back where it was after a tap on nothing", () => {
    const { head, hand } = sitDown(0);

    head.drag(0, 50);

    const before = pitchOf(head);

    hand.tap(MIDDLE);
    expect(pitchOf(head)).not.toBeCloseTo(before, 3);

    hand.tap(SKY);
    expect(hand.isLeantIn).toBe(false);
    expect(pitchOf(head)).toBeCloseTo(before, 5);
  });

  it("leaves the head alone when it had not leant in", () => {
    const { head, hand } = sitDown(0);

    head.drag(0, 50);

    const before = pitchOf(head);

    hand.leanOut();
    expect(pitchOf(head)).toBeCloseTo(before, 5);
  });
});

it("presses at once on a large picture", () => {
  const { hand } = sitDown(0.5, { width: 1440, height: 900 });

  hand.tap(MIDDLE);
  expect(hand.isLeantIn).toBe(false);
  expect(pressScreen).toHaveBeenCalledOnce();
});
