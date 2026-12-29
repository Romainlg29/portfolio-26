import { Mesh, Object3D, PerspectiveCamera, Vector2 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { putInReach } from "@/headset/cockpitInReach";
import { ScreenCursor } from "@/headset/ScreenCursor";
import { CockpitAim } from "@/jet/cockpit/CockpitAim";

vi.mock("@/sound/cues", () => ({ playCue: () => {} }));

const HEIGHT = 220;

/** A screen with one place to press, all of its right half. */
const createScreen = () => {
  const activate = vi.fn<(at: { x: number; y: number }) => void>();
  const mark = new Vector2(-1, -1);
  const regionAt = (across: number) => (across > 0.5 ? { activate } : null);

  return {
    activate,
    mark,
    screen: { mesh: new Mesh(), console: { height: HEIGHT, regionAt }, mark },
  };
};

const show = ({ screen }: ReturnType<typeof createScreen>): (() => void) =>
  putInReach(
    new CockpitAim(
      {} as HTMLCanvasElement,
      new PerspectiveCamera(),
      new Object3D(),
      [{ mesh: new Mesh(), console: {} }, screen] as never,
    ),
  );

const STILL = { across: 0, down: 0 };
const RIGHT = { across: 1, down: 0 };

describe("the cursor on the wide screen", () => {
  let shown = createScreen();
  let takeAway = (): void => {};

  beforeEach(() => {
    shown = createScreen();
    takeAway = show(shown);
  });
  afterEach(() => takeAway());

  it("goes with the thumb as fast both ways, and stays on the glass", () => {
    const cursor = new ScreenCursor();

    cursor.follow({ across: 0.5, down: 0.5 }, 0.1);

    const { across, down } = cursor.point!;

    expect((across - 0.5) * 720).toBeCloseTo((down - 0.5) * HEIGHT);
    expect(shown.mark.toArray()).toEqual([across, down]);
    cursor.follow({ across: 1, down: 1 }, 60);
    expect(cursor.point!.across).toBeLessThan(1);
    expect(cursor.point!.down).toBeLessThan(1);
    cursor.follow({ across: -1, down: -1 }, 60);
    expect(cursor.point!.across).toBeGreaterThan(0);
    expect(cursor.point!.down).toBeGreaterThan(0);
  });

  it("presses what it is on, and nothing on bare glass", () => {
    const cursor = new ScreenCursor();

    cursor.follow(STILL, 0.1);
    expect(cursor.press()).toBe(false);
    cursor.follow(RIGHT, 0.1);
    expect(cursor.press()).toBe(true);

    const at = shown.activate.mock.lastCall![0];

    expect(at.x).toBeCloseTo(360 + 48);
    expect(at.y).toBeCloseTo(HEIGHT / 2);
  });

  it("goes off as the throttle is let go, and comes back where it was", () => {
    const cursor = new ScreenCursor();

    cursor.follow(RIGHT, 0.1);

    const { across } = cursor.point!;

    cursor.follow(null, 0.1);
    expect(cursor.point).toBeNull();
    expect(shown.mark.toArray()).toEqual([-1, -1]);
    expect(cursor.press()).toBe(false);
    cursor.follow(STILL, 0.1);
    expect(cursor.point!.across).toBe(across);
  });

  it("leaves a screen that another one takes the place of", () => {
    const cursor = new ScreenCursor();
    const next = createScreen();

    cursor.follow(STILL, 0.1);
    takeAway();
    takeAway = show(next);
    cursor.follow(STILL, 0.1);
    expect(shown.mark.x).toBe(-1);
    expect(next.mark.x).toBe(0.5);
  });
});
