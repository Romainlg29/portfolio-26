import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { LeverGrip } from "@/dogfight/input/LeverGrip";
import { keepTouch } from "@/dogfight/menu/keepTouch";
import { type PressAt, pressHandlers } from "@/shell/presses";

const BOX = { left: 0, top: 0, right: 80, bottom: 48 };

/** A key, and what a browser may tell it. */
const makeKey = (pressAt: PressAt) => {
  const act = vi.fn();
  const key = pressHandlers(act, { at: -Infinity, isHeld: false }, pressAt);
  const currentTarget = { getBoundingClientRect: () => BOX };

  return {
    act,
    down: (timeStamp: number) => key.onPointerDown({ timeStamp }),
    lift: (timeStamp: number, clientX = 40) =>
      key.onPointerUp({ timeStamp, clientX, clientY: 20, currentTarget }),
    cancel: () => key.onPointerCancel(),
    click: (timeStamp: number, detail: number) =>
      key.onClick({ timeStamp, detail }),
  };
};

describe("a key pressed while the other thumb steers", () => {
  it("acts without a click, which a second finger never makes", () => {
    const drawer = makeKey("down");
    const menu = makeKey("lift");

    drawer.down(1000);
    expect(drawer.act).toHaveBeenCalledTimes(1);

    menu.down(1000);
    expect(menu.act).not.toHaveBeenCalled();
    menu.lift(1090);
    expect(menu.act).toHaveBeenCalledTimes(1);
  });

  it.each(["down", "lift"] as const)(
    "acts once by its %s, whatever click comes after",
    (pressAt) => {
      const key = makeKey(pressAt);

      key.down(1000);
      key.lift(2500);
      key.click(2510, 0);
      key.click(2510, 1);

      expect(key.act).toHaveBeenCalledTimes(1);
    },
  );

  it("is still pressed by a keyboard, which only clicks", () => {
    const key = makeKey("lift");

    key.click(5000, 0);

    expect(key.act).toHaveBeenCalledTimes(1);
  });

  it("is let go of by a finger that slides off or is taken away", () => {
    const key = makeKey("lift");

    key.down(1000);
    key.lift(1100, 200);
    key.down(2000);
    key.cancel();
    key.lift(2100);

    expect(key.act).not.toHaveBeenCalled();
  });
});

describe("the thumb on the throttle", () => {
  it("has it, even if the one before was never seen to leave", () => {
    const grip = new LeverGrip();

    grip.take({ pointerId: 1, y: 300 }, 0.5);
    grip.take({ pointerId: 2, y: 400 }, 0.5);

    expect(grip.slide({ pointerId: 1, y: 200 }, 200)).toBeNull();
    expect(grip.slide({ pointerId: 2, y: 360 }, 200)).toBeGreaterThan(0.5);
  });

  it("leaves it for good, and only by itself", () => {
    const grip = new LeverGrip();

    grip.take({ pointerId: 2, y: 400 }, 0.5);
    grip.leave(1);
    expect(grip.slide({ pointerId: 2, y: 400 }, 200)).toBe(0.5);
    grip.leave(2);
    expect(grip.slide({ pointerId: 2, y: 360 }, 200)).toBeNull();
  });
});

describe("a finger on what flies the jet", () => {
  it("is kept from the browser's own swipes until it is taken off", () => {
    const place = new EventTarget();
    const leave = keepTouch(place);
    const touch = () => new Event("touchstart", { cancelable: true });

    expect(place.dispatchEvent(touch())).toBe(false);
    leave();
    expect(place.dispatchEvent(touch())).toBe(true);
  });
});

describe("what lies over what under the right thumb", () => {
  const css = readFileSync(
    new URL("../src/dogfight/dogfight.css", import.meta.url),
    "utf8",
  );
  const read = (selector: string, name: string): string | undefined =>
    css
      .split(`\n${selector} {`)[1]
      ?.split("\n}")[0]
      ?.match(new RegExp(`\\n  ${name}: ([^;]+);`))?.[1];

  it("is the throttle over the plate between the keys", () => {
    expect(Number(read(".touch-lever", "z-index"))).toBeGreaterThan(
      Number(read(".touch-keys", "z-index")),
    );
  });

  it("is not the empty room beside the open drawer", () => {
    expect(read(".touch-more", "pointer-events")).toBe("none");
    expect(read(".touch-more > *", "pointer-events")).toBe("auto");
  });
});
