import type { PointerEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { SeatHand } from "@/dogfight/seat/SeatHand";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { useControls } from "@/dogfight/input/useControls";
import { createLookHandlers } from "@/dogfight/menu/useHeadLook";

type Moved = Partial<PointerEvent>;

/** Drags by 10 to the right and 20 down. Returns how the head was turned. */
const drag = (pointerType: string, moved: Moved) => {
  const turn = vi.fn<(right: number, down: number) => void>();
  const look = createLookHandlers({
    combat: { head: { drag: turn } },
    mouse: { take: () => {} },
    hand: new SeatHand(new HeadLook()),
  } as unknown as Dogfight);
  const picture = {
    setPointerCapture: () => {},
    hasPointerCapture: () => true,
  };
  const send = (event: Moved) =>
    ({ pointerType, currentTarget: picture, ...event }) as PointerEvent;

  look.onPointerDown(send({ clientX: 100, clientY: 100 }));
  look.onPointerMove(send({ clientX: 110, clientY: 120, ...moved }));

  return turn.mock.calls[0]!;
};

const dragFinger = () => drag("touch", {});
const dragMouse = () => drag("mouse", { movementX: 10, movementY: 20 });

beforeEach(() => {
  vi.stubGlobal("document", { pointerLockElement: null });
  useControls.getState().reset();
});
afterEach(() => vi.unstubAllGlobals());

describe("two fingers on the dogfight's picture", () => {
  it("lets the last one down pull, and does not jump between them", () => {
    const turn = vi.fn<(right: number, down: number) => void>();
    const look = createLookHandlers({
      combat: { head: { drag: turn } },
      mouse: { take: () => {} },
      hand: new SeatHand(new HeadLook()),
    } as unknown as Dogfight);
    const currentTarget = {
      setPointerCapture: () => {},
      hasPointerCapture: () => true,
    };
    const touch = (pointerId: number, clientX: number) =>
      ({
        pointerType: "touch",
        currentTarget,
        pointerId,
        clientX,
        clientY: 100,
      }) as unknown as PointerEvent;

    look.onPointerDown(touch(1, 100));
    look.onPointerDown(touch(2, 400));
    look.onPointerMove(touch(1, 105));
    look.onPointerMove(touch(2, 410));

    expect(turn.mock.calls).toEqual([[10, -0]]);
  });
});

describe("a finger on the dogfight's picture", () => {
  it("pulls it along both ways, where a mouse goes where to look", () => {
    const [fingerRight, fingerDown] = dragFinger();
    const [mouseRight, mouseDown] = dragMouse();

    // The head's own drag is to the left, and down
    expect([fingerRight, fingerDown]).toEqual([10, -20]);
    expect(Math.sign(mouseRight)).toBe(-1);
    expect(Math.sign(mouseDown)).toBe(1);
  });

  it("turns the head where the browser does not say how far it moved", () => {
    expect(
      drag("touch", { movementX: undefined, movementY: undefined }),
    ).toEqual([10, -20]);
  });

  it("goes the other way once that is asked for, as a mouse does", () => {
    const before = [dragFinger()[1], dragMouse()[1]];

    useControls.setState({ isLookUpInverted: true });

    expect([dragFinger()[1], dragMouse()[1]]).toEqual(
      before.map((down) => -down),
    );
  });
});
