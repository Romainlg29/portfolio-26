import { beforeEach, describe, expect, it, vi } from "vitest";
import { CameraDrag } from "@/dogfight/menu/film/CameraDrag";

type Finger = { id: number; x: number; y?: number; isPrimary?: boolean };

const film = { turn: vi.fn(), zoom: vi.fn() };
const onPress = vi.fn();

/** What a browser tells of a pointer, which there is none of here. */
const tell = (
  type: string,
  { id, x, y = 0, isPrimary = true }: Finger,
  pointerType = "touch",
): Event =>
  Object.assign(new Event(type), {
    pointerId: id,
    clientX: x,
    clientY: y,
    isPrimary,
    pointerType,
  });

const connect = () => {
  const element = Object.assign(new EventTarget(), {
    setPointerCapture: vi.fn(),
  });

  new CameraDrag(film, onPress).connect(element as unknown as HTMLElement);

  return element;
};

beforeEach(() => vi.clearAllMocks());

describe("a finger on the picture of a replay", () => {
  it("presses, though it is never quite still", () => {
    const stage = connect();

    stage.dispatchEvent(tell("pointerdown", { id: 1, x: 100 }));
    stage.dispatchEvent(tell("pointermove", { id: 1, x: 108, y: 4 }));
    stage.dispatchEvent(tell("pointerup", { id: 1, x: 108, y: 4 }));

    expect(onPress).toHaveBeenCalledExactlyOnceWith(true);
    expect(film.turn).not.toHaveBeenCalled();
  });

  it("turns the camera once it goes farther, and is no press then", () => {
    const stage = connect();

    stage.dispatchEvent(tell("pointerdown", { id: 1, x: 100 }));
    stage.dispatchEvent(tell("pointermove", { id: 1, x: 130 }));
    stage.dispatchEvent(tell("pointerup", { id: 1, x: 130 }));

    expect(film.turn).toHaveBeenCalled();
    expect(onPress).not.toHaveBeenCalled();
  });

  it("presses after one whose end was never told", () => {
    const stage = connect();

    stage.dispatchEvent(tell("pointerdown", { id: 1, x: 100 }));
    stage.dispatchEvent(tell("pointerdown", { id: 2, x: 100 }));
    stage.dispatchEvent(tell("pointerup", { id: 2, x: 100 }));

    expect(onPress).toHaveBeenCalledOnce();
  });
});
