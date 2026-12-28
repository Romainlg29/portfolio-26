import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickAsPressed } from "@/access/headsetClicks";

/** Node has no such event. */
class FakePointerEvent extends Event {
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);

    const { pointerId, clientX, clientY, button = 0 } = init;

    Object.assign(this, { pointerId, clientX, clientY, button });
  }
}

const start = () => {
  const canvas = new EventTarget();
  const stop = clickAsPressed(canvas, canvas);
  const clicks: PointerEvent[] = [];

  canvas.addEventListener("click", (event) =>
    clicks.push(event as PointerEvent),
  );

  const send = (type: string, pointerId: number, clientX = 100): void => {
    canvas.dispatchEvent(
      new PointerEvent(type, { pointerId, clientX, clientY: 50 }),
    );
  };

  return { send, clicks, stop };
};

beforeEach(() => vi.stubGlobal("PointerEvent", FakePointerEvent));
afterEach(() => vi.unstubAllGlobals());

describe("a press of a headset's trigger", () => {
  it("clicks once, by the pointer that pressed, whatever the browser says", () => {
    const { send, clicks } = start();

    send("pointerdown", 6);
    send("pointerup", 6);
    send("click", -1);

    expect(clicks.map(({ pointerId }) => pointerId)).toEqual([6]);
  });

  it("clicks where it was aimed, though the pull moved the ray", () => {
    const { send, clicks } = start();

    send("pointerdown", 6);
    send("pointerup", 7, 110);

    expect(clicks).toMatchObject([{ pointerId: 6, clientX: 100 }]);
  });

  it("clicks each time it is pulled", () => {
    const { send, clicks } = start();

    for (const id of [6, 9]) {
      send("pointerdown", id);
      send("pointerup", id);
      send("click", id + 1);
    }

    expect(clicks.map(({ pointerId }) => pointerId)).toEqual([6, 9]);
  });

  it("does not click after a drag, or one that was called off", () => {
    const { send, clicks } = start();

    send("pointerdown", 6);
    send("pointerup", 6, 200);
    send("pointerdown", 7);
    send("pointercancel", 7);
    send("pointerup", 7);

    expect(clicks).toEqual([]);
  });

  it("leaves the browser's clicks alone once it has stopped", () => {
    const { send, clicks, stop } = start();

    stop();
    send("pointerdown", 6);
    send("pointerup", 6);
    send("click", 3);

    expect(clicks.map(({ pointerId }) => pointerId)).toEqual([3]);
  });
});
