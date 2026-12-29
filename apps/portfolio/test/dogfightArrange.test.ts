import { beforeEach, describe, expect, it, vi } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { type Arrangement, ITEMS, PLAIN, PLAIN_ITEM } from "@/deck/arrangement";
import { rereadLook, useLook } from "@/deck/useLook";
import { Arranger } from "@/dogfight/hud/arrange/Arranger";
import { readArrangeKeys } from "@/dogfight/hud/arrange/arrangeKeys";
import { paintArranging } from "@/dogfight/hud/arrange/paintArranging";
import {
  choose,
  startArranging,
  useArranging,
} from "@/dogfight/hud/arrange/useArranging";
import { boxOf, placeItem } from "@/dogfight/hud/placeItem";
import { Scope } from "@/dogfight/hud/Scope";
import { SHEET, slotOf } from "@/dogfight/hud/Sheet";

const WIDTH = 1200;
const HEIGHT = 760;

/** A canvas that notes where each word ends up, and how large. */
const createScope = (arrangement: Arrangement = PLAIN) => {
  const words = new Map<string, { x: number; y: number; size: number }>();
  let now = { x: 0, y: 0, size: 1 };
  const before: (typeof now)[] = [];
  const context = new Proxy(
    {
      canvas: { clientWidth: WIDTH, clientHeight: HEIGHT, width: 0, height: 0 },
      save: () => void before.push(now),
      restore: () => {
        now = before.pop()!;
      },
      translate: (x: number, y: number) => {
        now = { ...now, x: now.x + x * now.size, y: now.y + y * now.size };
      },
      scale: (by: number) => {
        now = { ...now, size: now.size * by };
      },
      fillText: (word: string, x: number, y: number) =>
        void words.set(word, {
          x: now.x + x * now.size,
          y: now.y + y * now.size,
          size: now.size,
        }),
    } as Record<string, unknown>,
    { get: (target, key: string) => target[key] ?? (() => {}) },
  );
  const scope = new Scope(context as unknown as CanvasRenderingContext2D);

  scope.begin(new PerspectiveCamera(58), 1);
  scope.arrangement = arrangement;

  return { scope, words };
};

/** The display as it is laid out now, as it would be painted next. */
const nowOf = (): Arrangement => useLook.getState().displays.desk ?? PLAIN;
const wordAt = (word: string, arrangement: Arrangement) => {
  const { scope, words } = createScope(arrangement);

  paintArranging(scope, new Arranger());

  return words.get(word)!;
};
const press = (id: string): void =>
  readArrangeKeys()
    .find((key) => key.id === id)!
    .press();

const kept = new Map<string, string>();

beforeEach(() => {
  kept.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, text: string) => void kept.set(key, text),
  });
  useLook.setState(useLook.getInitialState());
  startArranging();
});

describe("the arranged display", () => {
  it("is narrower without smaller letters, and smaller without being narrower", () => {
    const plain = wordAt("KT", PLAIN);
    const narrow = wordAt("KT", { ...PLAIN, spread: 0.5 });
    const small = wordAt("KT", { ...PLAIN, text: 0.6 });

    expect(plain.x).toBeLessThan(narrow.x);
    expect(narrow.x).toBeLessThan(WIDTH / 2);
    expect(narrow.size).toBe(1);
    expect(small.size).toBe(0.6);
    expect(Math.abs(small.x - plain.x)).toBeLessThan(40);
  });

  it("moves all that goes with the head, and leaves out what is hidden", () => {
    const lower = { ...PLAIN, down: 0.1 };

    for (const word of ["KT", "FT", "2:34", "MISSILE"]) {
      expect(wordAt(word, lower).y - wordAt(word, PLAIN).y).toBeCloseTo(76);
    }
    expect(
      wordAt("KT", {
        ...PLAIN,
        items: { speed: { ...PLAIN_ITEM, isHidden: true } },
      }),
    ).toBeUndefined();
  });

  it("writes over a screen only what the pilot has put there", () => {
    const writtenWith = (arrangement: Arrangement): number => {
      const { scope, words } = createScope(arrangement);
      const attitude = new PerspectiveCamera().quaternion;

      // A screen that covers all there is to see
      scope.keepClear(
        [new Vector3(-9, -9, -1), new Vector3(9, 9, -1)],
        attitude,
      );
      scope.placed("speed", () => scope.text("KT", { x: 300, y: 400 }));

      return words.size;
    };
    const moved = { speed: { ...PLAIN_ITEM, down: 0.1 } };

    expect(writtenWith(PLAIN)).toBe(0);
    expect(writtenWith({ ...PLAIN, spread: 0.7 })).toBe(0);
    expect(writtenWith({ ...PLAIN, items: moved })).toBe(1);
  });
});

const createArranger = () => {
  const arranger = new Arranger();

  arranger.scope = createScope(nowOf()).scope;

  return arranger;
};

describe("dragging on the display", () => {
  it("has what is dragged follow, and stay where it is let go of", () => {
    const arranger = createArranger();
    const { left, top } = boxOf("speed", arranger.scope!);
    const from = { x: left + 5, y: top + 5 };
    const before = placeItem("speed", arranger.scope!);

    arranger.take(from);
    for (const steps of [1, 2, 3]) {
      arranger.scope!.arrangement = nowOf();
      arranger.move({ x: from.x + steps * 40, y: from.y - steps * 20 });
    }
    expect(kept.size).toBe(0);
    arranger.letGo();

    const { x, y } = placeItem("speed", createScope(nowOf()).scope);

    // It may be drawn to a line that is near
    expect(Math.abs(x - before.x - 120)).toBeLessThan(6);
    expect(Math.abs(y - before.y + 60)).toBeLessThan(6);
    // The next visit finds it there
    useLook.setState(useLook.getInitialState());
    rereadLook();
    expect(placeItem("speed", createScope(nowOf()).scope).x).toBeCloseTo(x);
  });

  it("loses nothing past the edge, and comes back from there at once", () => {
    const arranger = createArranger();
    const from = placeItem("altitude", arranger.scope!);
    const drag = (x: number): void => {
      arranger.scope!.arrangement = nowOf();
      arranger.move({ x, y: from.y });
    };

    arranger.take(from);
    drag(9000);
    arranger.scope!.arrangement = nowOf();
    expect(boxOf("altitude", arranger.scope!).right).toBeLessThanOrEqual(WIDTH);
    drag(from.x);
    arranger.scope!.arrangement = nowOf();
    expect(
      Math.abs(placeItem("altitude", arranger.scope!).x - from.x),
    ).toBeLessThan(6);
  });

  it("lowers the lock's circle by as many degrees as it is dragged", () => {
    const arranger = createArranger();
    const { middleX, middleY } = arranger.scope!;

    arranger.take({ x: middleX, y: middleY });
    expect(useArranging.getState().subject).toBe("circle");
    arranger.move({
      x: middleX,
      y: middleY + arranger.scope!.pixelsOff(Math.PI / 36),
    });
    arranger.letGo();
    expect(nowOf().aimDegrees).toBeCloseTo(5);
  });
});

describe("the keys and what they keep", () => {
  it("changes one item by its keys, and puts all back", () => {
    choose("clock");
    press("bigger");
    press("hide");
    expect(nowOf().items.clock).toMatchObject({ size: 1.1, isHidden: true });
    choose("warnings");
    expect(readArrangeKeys().some(({ id }) => id === "hide")).toBe(false);
    choose("all");
    press("spread-1");
    expect(nowOf().spread).toBe(0.9);
    press("putBack");
    expect(nowOf()).toEqual(PLAIN);
    press("done");
    expect(useArranging.getState().isOn).toBe(false);
  });

  it("takes nothing that it cannot read from what was kept", () => {
    kept.set(
      "dogfight-look",
      `{"paint":"grey","displays":{"desk":{"spread":99,"aimDegrees":"low","items":{"speed":{"right":0.1}}}}}`,
    );
    rereadLook();
    expect(nowOf()).toEqual({
      ...PLAIN,
      items: { speed: { ...PLAIN_ITEM, right: 0.1 } },
    });
  });
});

describe("making an item larger, and lining it up", () => {
  const createArranger = (item: "speed" | "altitude") => {
    const arranger = new Arranger();

    arranger.scope = createScope(nowOf()).scope;
    choose(item);

    return arranger;
  };

  it("grows by a corner, and the corner across from it stays", () => {
    const arranger = createArranger("altitude");
    const before = boxOf("altitude", arranger.scope!);
    const width = before.right - before.left;
    const height = before.bottom - before.top;

    arranger.take({ x: before.left, y: before.bottom });
    arranger.move({
      x: before.left - width / 2,
      y: before.bottom + height / 2,
    });
    arranger.letGo();

    const after = boxOf("altitude", createScope(nowOf()).scope);

    expect(nowOf().items.altitude!.size).toBeCloseTo(1.5);
    expect(after.right).toBeCloseTo(before.right, 0);
    expect(after.top).toBeCloseTo(before.top, 0);
  });

  it("is drawn to the middle of the picture when it comes near", () => {
    const arranger = createArranger("speed");
    const { left, right, top, bottom } = boxOf("speed", arranger.scope!);
    const from = { x: (left + right) / 2, y: (top + bottom) / 2 };

    arranger.take(from);
    arranger.move({ x: WIDTH / 2 + 4, y: from.y });

    const now = boxOf("speed", createScope(nowOf()).scope);

    expect((now.left + now.right) / 2).toBeCloseTo(WIDTH / 2, 0);
    expect(arranger.guides.x).toBeCloseTo(WIDTH / 2);
    arranger.letGo();
    expect(arranger.guides).toEqual({ x: null, y: null });
  });
});

describe("the sheet of what is off the display", () => {
  it("has a part for each item, and none over another", () => {
    for (const [index, item] of ITEMS.entries()) {
      const one = slotOf(item);

      expect(one.right).toBeLessThanOrEqual(SHEET.width);
      expect(one.bottom).toBeLessThanOrEqual(SHEET.height);
      for (const other of ITEMS.slice(index + 1)) {
        const two = slotOf(other);
        const isApart =
          one.right <= two.left ||
          two.right <= one.left ||
          one.bottom <= two.top ||
          two.bottom <= one.top;

        expect(isApart, `${item} and ${other}`).toBe(true);
      }
    }
  });
});
