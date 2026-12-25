import { describe, expect, it, vi } from "vitest";
import { findCommand, typeInto } from "@/consoles/commands";
import { Painter } from "@/consoles/Painter";
import { CONSOLE_WIDTH, nextRegion, regionAt } from "@/consoles/regions";

const HEIGHT = 480;

/** A canvas that draws nothing, for what is worked out beside the drawing. */
const createPainter = (): Painter => {
  const context = new Proxy(
    { canvas: { width: CONSOLE_WIDTH } },
    {
      get: (target, name) =>
        name in target
          ? target[name as keyof typeof target]
          : () => ({ width: 10 }),
      set: () => true,
    },
  );
  const painter = new Painter(context as unknown as CanvasRenderingContext2D);

  painter.begin(HEIGHT, { activeId: null, query: "" });

  return painter;
};

/** Presses the console where a ray met its mesh. */
const pressAt = (painter: Painter, x: number, y: number): string | null =>
  regionAt(painter.regions, x / CONSOLE_WIDTH, y / HEIGHT, HEIGHT)?.id ?? null;

describe("a press on a console", () => {
  it("finds the region under the mesh's coordinates", () => {
    const painter = createPainter();

    painter.press("row", { x: 0, y: 100, width: 720, height: 50 }, vi.fn());

    expect(pressAt(painter, 360, 101)).toBe("row");
    expect(pressAt(painter, 360, 99)).toBeNull();
    expect(pressAt(painter, 360, 150)).toBeNull();
  });

  it("takes the region drawn last where two meet", () => {
    const painter = createPainter();
    const box = { x: 10, y: 10, width: 100, height: 100 };

    painter.press("under", box, vi.fn());
    painter.press("over", box, vi.fn());

    expect(pressAt(painter, 50, 50)).toBe("over");
  });

  it("follows what has scrolled, and misses what has scrolled away", () => {
    const painter = createPainter();
    const body = { x: 0, y: 92, width: 720, height: 336 };

    painter.scrolled(body, 100, () => {
      painter.press("first", { x: 0, y: 92, width: 720, height: 96 }, vi.fn());
      painter.press("next", { x: 0, y: 188, width: 720, height: 96 }, vi.fn());
    });

    expect(painter.regions.map(({ id }) => id)).toEqual(["next"]);
    expect(pressAt(painter, 300, 100)).toBe("next");
  });
});

describe("the arrow keys", () => {
  it("go round the regions both ways, from none to the first", () => {
    const painter = createPainter();
    const box = { x: 0, y: 0, width: 1, height: 1 };

    for (const id of ["one", "two"]) painter.press(id, box, vi.fn());

    const { regions } = painter;

    expect(nextRegion(regions, null, 1)?.id).toBe("one");
    expect(nextRegion(regions, "two", 1)?.id).toBe("one");
    expect(nextRegion(regions, "one", -1)?.id).toBe("two");
    expect(nextRegion([], "one", 1)).toBeNull();
  });
});

describe("the prompt", () => {
  it("types letters, and takes them back", () => {
    const typed = ["a", "e", "Shift", "Backspace", "e"].reduce(
      (query, key) => typeInto(query, key),
      "",
    );

    expect(typed).toBe("ae");
  });

  it("finds a page or a project by the start of its name, then by any part", () => {
    expect(findCommand("aero")?.path).toBe("/projects/aeronautic");
    expect(findCommand("JET")?.path).toBe("/jet");
    expect(findCommand("kit")?.path).toBe("/projects/earthkit");
    expect(findCommand(" ")).toBeNull();
    expect(findCommand("nonsense")).toBeNull();
  });
});
