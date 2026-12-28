import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console } from "@/consoles";
import { Painter } from "@/consoles/Painter";
import { useDeck } from "@/deck/useDeck";
import { useBoardOnScreen } from "@/jet/cockpit/boardOnScreen";
import { PICTURES } from "@/jet/cockpit/pages/pictures/paintPicture";
import { paintWideScreen } from "@/jet/cockpit/paintWideScreen";
import { PAGES, showPage, useCockpit } from "@/jet/cockpit/useCockpit";
import { keepMoving } from "@/jet/cockpit/useLivePage";
import { useWeightOnWheels } from "@/jet/sensors";

type Draw = (painter: Painter) => void;

/** All that is asked of the canvas at a moment, and whether it is said to move. */
const drawAt = (draw: Draw, milliseconds: number) => {
  const calls: unknown[] = [];
  const context = new Proxy(
    { canvas: { width: 720 }, measureText: () => ({ width: 10 }) },
    {
      get: (known, name): unknown =>
        Reflect.get(known, name) ??
        ((...values: unknown[]) => void calls.push([name, ...values])),
      set: (_known, name, value) => calls.push([name, value]) > 0,
    },
  ) as unknown as CanvasRenderingContext2D;
  const painter = new Painter(context);

  vi.spyOn(performance, "now").mockReturnValue(milliseconds);
  painter.begin(222, { activeId: null, query: "" });
  draw(painter);

  return { picture: JSON.stringify(calls), isMoving: painter.isMoving };
};

/** Whether it is another picture a moment later, and whether it says so. */
const watch = (draw: Draw) => {
  const before = drawAt(draw, 0);

  return {
    moves: before.picture !== drawAt(draw, 700).picture,
    saysSo: before.isMoving,
  };
};

const paintScreen: Draw = (painter) => void paintWideScreen(null)(painter, 0);

const cockpit = useCockpit.getState();
const deck = useDeck.getState();

beforeEach(() => {
  useCockpit.setState(cockpit, true);
  useDeck.setState(deck, true);
  useBoardOnScreen.setState({ board: null });
  useWeightOnWheels.setState({ isOnWheels: true });
});

afterEach(() => void vi.restoreAllMocks());

describe("a picture that moves says so", () => {
  it.each(Object.entries(PICTURES))("as %s", (_name, draw) => {
    const { moves, saysSo } = watch(draw);

    expect(saysSo).toBe(moves);
  });

  it.each([true, false])("on every page, on the wheels: %s", (isOnWheels) => {
    useWeightOnWheels.setState({ isOnWheels });

    for (const page of PAGES) {
      showPage(page);

      const { moves, saysSo } = watch(paintScreen);

      expect(saysSo, page).toBe(moves);
    }
  });

  it("while an opponent is looked for, in the hangar and in the air", () => {
    const board = {
      title: "Looking for an opponent",
      back: null,
      progress: null,
      hero: { picture: "search", text: "0:12" },
      tabs: [],
      lines: [],
      alert: null,
      entries: [],
      pilots: [],
      groups: [],
      listens: null,
      isCompact: false,
      isSideways: false,
      isWorn: false,
    } as const;
    const moving = { moves: true, saysSo: true };

    showPage("dogfight");
    expect(watch(paintScreen)).toEqual({ moves: false, saysSo: false });
    useDeck.setState({ status: { board } as never });
    expect(watch(paintScreen)).toEqual(moving);

    useDeck.setState(deck, true);
    showPage("tactical");
    useBoardOnScreen.setState({ board });
    expect(watch(paintScreen)).toEqual(moving);
  });
});

describe("a screen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", { hidden: false });
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("is drawn again only while something on it moves", () => {
    const refresh = vi.fn<() => void>();
    const screen = { isMoving: false, refresh };
    const stop = keepMoving(screen as unknown as Console);

    vi.advanceTimersByTime(1000);
    expect(refresh).not.toHaveBeenCalled();

    screen.isMoving = true;
    vi.advanceTimersByTime(1000);
    expect(refresh).toHaveBeenCalledTimes(10);

    stop();
    vi.advanceTimersByTime(1000);
    expect(refresh).toHaveBeenCalledTimes(10);
  });
});
