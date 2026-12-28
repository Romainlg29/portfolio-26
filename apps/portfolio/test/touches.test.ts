import type { ThreeEvent } from "@react-three/fiber";
import { describe, expect, it, vi } from "vitest";
import { isTouchDown } from "@/access/touches";
import type { Console } from "@/consoles/Console";
import { createDrag } from "@/consoles/useConsolePointer";

const HEIGHT = 480;

/** A touch on a screen of 480 units, which is as many pixels tall. */
const touchAt = (y: number, buttons = 1) =>
  ({
    pointerType: "touch",
    button: 0,
    buttons,
    clientX: 0,
    clientY: y,
    uv: { x: 0.5, y: y / HEIGHT },
  }) as ThreeEvent<PointerEvent>;

const press = (...places: readonly number[]) => {
  const scrollBy = vi.fn<(units: number) => void>();
  const screen = { height: HEIGHT, regionAt: () => null, scrollBy };
  const drag = createDrag(screen as unknown as Console);
  const [first, ...rest] = places;

  drag.start(touchAt(first!), true);
  for (const y of rest) drag.move(touchAt(y));

  return { drag, scrollBy };
};

describe("a touch on a console", () => {
  it("is a press for as long as it only trembles", () => {
    const { drag } = press(200, 205, 196, 204, 195, 206, 197, 203);

    expect(drag.isPress()).toBe(true);
  });

  it("scrolls the page along with it, and presses nothing at the end", () => {
    const { drag, scrollBy } = press(200, 170, 140, 200);

    expect(scrollBy.mock.calls[0]![0]).toBeCloseTo(30);
    expect(drag.isPress()).toBe(false);
  });
});

describe("a headset's ray, which hovers as a touch", () => {
  it("scrolls nothing once its trigger is let go", () => {
    const { drag, scrollBy } = press(200);

    drag.letGo();

    expect(drag.move(touchAt(100, 0))).toBe(false);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("points like a mouse until it presses", () => {
    expect(isTouchDown({ pointerType: "touch", buttons: 0 })).toBe(false);
    expect(isTouchDown({ pointerType: "touch", buttons: 1 })).toBe(true);
    expect(isTouchDown({ pointerType: "mouse", buttons: 1 })).toBe(false);
  });
});
