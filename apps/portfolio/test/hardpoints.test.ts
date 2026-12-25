import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assign,
  type Assignment,
  EMPTY,
  nextAt,
  pylonsOf,
  readAssignment,
  summarize,
} from "@/jet/hardpoints/assignment";
import { fittingAt, hardpoints } from "@/jet/hardpoints/hardpoints";
import { type Anchor, placeLabels } from "@/jet/hardpoints/labelLayout";
import { presetNamed, presetOf, presets } from "@/jet/hardpoints/presets";
import { PYLON_MASS_KILOGRAMS, storeOf } from "@/jet/hardpoints/storeKinds";

describe("an assignment", () => {
  it("hangs a store only where it fits", () => {
    expect(assign(EMPTY, "bay-1", "fuel_tank")).toBe(EMPTY);
    expect(assign(EMPTY, "left-wing-1", "fuel_tank")).toEqual({
      "left-wing-1": "fuel_tank",
    });
  });

  it("goes through all that fits, then nothing, and round again", () => {
    let assignment: Assignment = EMPTY;
    const seen = [];

    for (let i = 0; i <= fittingAt("right-wing-2").length; i += 1) {
      const kind = nextAt(assignment, "right-wing-2");

      seen.push(kind);
      assignment = assign(assignment, "right-wing-2", kind);
    }

    expect(seen).toEqual([...fittingAt("right-wing-2"), null]);
    expect(assignment).toEqual(EMPTY);
  });

  it("is stealth until something is under its wings, a bare pylon included", () => {
    const strike = presetNamed("strike").assignment;
    const heavy = presetNamed("heavy").assignment;

    expect(summarize(strike, false).isStealth).toBe(true);
    expect(summarize(strike, true).isStealth).toBe(false);
    expect(summarize(heavy, false).isStealth).toBe(false);
  });

  it("weighs its stores and the pylons they need", () => {
    const tank = assign(EMPTY, "left-wing-1", "fuel_tank");

    expect(pylonsOf(tank, false)).toEqual(["left-wing-1"]);
    expect(summarize(tank, false).massKilograms).toBe(
      storeOf("fuel_tank").massKilograms + PYLON_MASS_KILOGRAMS,
    );
    expect(summarize(tank, true).massKilograms).toBe(
      storeOf("fuel_tank").massKilograms + 4 * PYLON_MASS_KILOGRAMS,
    );
  });

  it("only keeps what is real of what was saved", () => {
    expect(
      readAssignment({
        "bay-1": "gbu_small",
        "bay-2": "cruise_missile",
        "bay-3": "banana",
        "tail-9": "gbu_small",
        "left-wing-1": 4,
      }),
    ).toEqual({ "bay-1": "gbu_small" });
    for (const broken of [null, 3, "bay-1", []]) {
      expect(readAssignment(broken)).toEqual(EMPTY);
    }
  });
});

describe("the presets", () => {
  it("only hang what fits, and are found again by what they hang", () => {
    for (const preset of presets) {
      expect(readAssignment(preset.assignment)).toEqual(preset.assignment);
      expect(presetOf(preset.assignment)).toBe(preset);
    }
    expect(presetOf({ "bay-1": "gbu_small" })).toBeNull();
  });
});

describe("the saved loadout", () => {
  const saved = new Map<string, string>();

  beforeEach(() => {
    saved.clear();
    vi.resetModules();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    });
  });

  it("comes back on the next visit", async () => {
    const first = await import("@/jet/hardpoints/useLoadout");

    first.useLoadout.getState().assign("right-wing-1", "cruise_missile");
    first.useLoadout.getState().togglePylons();
    vi.resetModules();

    const next = await import("@/jet/hardpoints/useLoadout");
    const { assignment, arePylonsFitted } = next.useLoadout.getState();

    expect(assignment["right-wing-1"]).toBe("cruise_missile");
    expect(arePylonsFitted).toBe(true);
  });

  it("starts again from the first preset when it cannot be read", async () => {
    const { parseSaved } = await import("@/jet/hardpoints/useLoadout");

    for (const text of [null, "", "{", "null", '{"assignment":'] as const) {
      expect(presetOf(parseSaved(text).assignment)?.id).toBe("air");
    }
  });
});

describe("placeLabels", () => {
  const area = { left: 16, top: 72, right: 860, bottom: 650 };
  const size = { width: 172, height: 44 };

  const overlaps = (places: ReturnType<typeof placeLabels>): boolean =>
    places.some((first, index) =>
      places
        .slice(index + 1)
        .some(
          (second) =>
            first.left === second.left &&
            Math.abs(first.top - second.top) < size.height,
        ),
    );

  it("keeps every label in the area and off the others", () => {
    const crowds: Anchor[][] = [
      hardpoints.map(({ id }, index) => ({ id, x: 430 + index, y: 640 })),
      hardpoints.map(({ id }, index) => ({ id, x: 80, y: 80 + index })),
      hardpoints.map(({ id }, index) => ({
        id,
        x: 100 + index * 70,
        y: 100 + index * 50,
      })),
    ];

    for (const anchors of crowds) {
      const places = placeLabels(anchors, area, size);

      expect(places).toHaveLength(anchors.length);
      expect(overlaps(places)).toBe(false);
      for (const { left, top } of places) {
        expect(left).toBeGreaterThanOrEqual(area.left);
        expect(left + size.width).toBeLessThanOrEqual(area.right);
        expect(top).toBeGreaterThanOrEqual(area.top);
        expect(top + size.height).toBeLessThanOrEqual(area.bottom);
        for (const { x, y } of anchors) {
          const isHidden =
            x > left &&
            x < left + size.width &&
            y > top &&
            y < top + size.height;

          expect(isHidden).toBe(false);
        }
      }
    }
  });

  it("names nothing that is out of the area", () => {
    const behindSettings = [{ id: "right-wing-2", x: 1000, y: 300 }];

    expect(placeLabels(behindSettings, area, size)).toEqual([]);
  });

  it("drops what a small window has no room for", () => {
    const anchors = hardpoints.map(({ id }, index) => ({
      id,
      x: 40 + index * 30,
      y: 150,
    }));
    const small = { left: 16, top: 108, right: 374, bottom: 258 };

    expect(overlaps(placeLabels(anchors, small, size))).toBe(false);
  });
});
