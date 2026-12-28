import { Vector3 } from "three";
import { beforeEach, describe, expect, it } from "vitest";
import { readWish, writeWish } from "@/deck/protocol";
import type { Wish } from "@/dogfight/combat/useDogfight";
import {
  nextCamera,
  resetHelmet,
  toggleHelmet,
  useHelmet,
} from "@/dogfight/hud/useHelmet";
import type { SKIES } from "@/dogfight/net/messages";
import { gain, suitSight } from "@/dogfight/scene/sight";
import {
  createAir,
  DECK,
  depthInDeck,
  isClear,
  rainAt,
  writeAir,
} from "@/dogfight/sky/airOf";
import { brightnessOf, Lightning, type Stroke } from "@/dogfight/sky/lightning";
import { Thunder } from "@/dogfight/sky/Thunder";

const airAt = (sky: (typeof SKIES)[number], altitude: number, flash = 0) =>
  writeAir(createAir(), { sky, altitude, flash });

const UNDER = 1000;
const INSIDE = (DECK.baseMeters + DECK.topMeters) / 2;
const OVER = DECK.topMeters + 500;

describe("the air of a sky", () => {
  it("is as it always was on a clear day, at any height", () => {
    for (const altitude of [0, INSIDE, OVER]) {
      expect(airAt("day", altitude)).toEqual(createAir());
    }
  });

  it("is the clear one over a storm, by day and by night", () => {
    expect(airAt("storm", OVER)).toEqual(airAt("day", OVER));
    expect(airAt("nightStorm", OVER)).toEqual(airAt("night", OVER));
  });

  it("is darker by night, and under a storm", () => {
    const light = (sky: (typeof SKIES)[number]) => airAt(sky, UNDER).white.y;

    expect(light("night")).toBeLessThan(light("day"));
    expect(light("storm")).toBeLessThan(light("day"));
    expect(light("nightStorm")).toBeLessThan(light("night"));
  });

  it("lets nothing be seen in the midst of the deck", () => {
    expect(airAt("storm", INSIDE).hazeMeters).toBeLessThan(200);
    expect(depthInDeck("storm", INSIDE)).toBe(1);
    expect(depthInDeck("night", INSIDE)).toBe(0);
  });

  it("lights up with a stroke, but not over the clouds", () => {
    expect(airAt("nightStorm", UNDER, 1).horizon.y).toBeGreaterThan(
      airAt("nightStorm", UNDER).horizon.y * 5,
    );
    expect(airAt("nightStorm", OVER, 1)).toEqual(airAt("nightStorm", OVER));
  });

  it("rains under the deck of a storm alone", () => {
    expect(rainAt("storm", UNDER)).toBe(1);
    expect(rainAt("storm", OVER)).toBe(0);
    expect(rainAt("night", UNDER)).toBe(0);
  });

  it("hides the heat of what is behind the deck or in it", () => {
    const at = (altitude: number, x = 0) => new Vector3(x, altitude, 0);

    expect(isClear("storm", at(UNDER), at(UNDER, 9000))).toBe(true);
    expect(isClear("storm", at(UNDER), at(OVER))).toBe(false);
    expect(isClear("storm", at(INSIDE), at(INSIDE, 400))).toBe(true);
    expect(isClear("storm", at(INSIDE), at(INSIDE, 600))).toBe(false);
    expect(isClear("day", at(UNDER), at(OVER))).toBe(true);
  });
});

const strokesOf = (sky: "storm" | "day", seconds: number): Stroke[] => {
  const lightning = new Lightning();
  const strokes = new Map<number, Stroke>();

  for (let at = 0; at < seconds; at += 0.1) {
    const stroke = lightning.at(sky, at);

    if (stroke) strokes.set(stroke.id, stroke);
  }

  return [...strokes.values()];
};

describe("lightning", () => {
  it("is the same for everybody in a fight", () => {
    expect(strokesOf("storm", 300)).toEqual(strokesOf("storm", 300));
    expect(strokesOf("storm", 300).length).toBeGreaterThan(15);
    expect(strokesOf("day", 300)).toEqual([]);
  });

  it("never flashes more than three times in a second", () => {
    const strokes = strokesOf("storm", 600);
    const brightness = Array.from({ length: 60_000 }, (_none, index) =>
      Math.max(
        0,
        ...strokes.map(({ startsAt }) => brightnessOf(index / 100 - startsAt)),
      ),
    );
    const rises = brightness.flatMap((now, index) =>
      now > (brightness[index - 1] ?? 0) + 0.1 ? [index / 100] : [],
    );

    expect(rises.length).toBeGreaterThan(strokes.length);
    for (const [index, at] of rises.entries()) {
      expect((rises[index + 3] ?? Infinity) - at).toBeGreaterThan(1);
    }
  });

  it("is heard once, and as late as it is far off", () => {
    const thunder = new Thunder();
    const eye = new Vector3(0, UNDER, 0);
    const claps: { at: number; stroke: Stroke }[] = [];

    for (let at = 0; at < 300; at += 0.05) {
      const clap = thunder.hear("storm", at, eye);

      if (clap) claps.push({ at, stroke: clap.stroke });
    }

    expect(claps.length).toBeGreaterThan(10);
    expect(new Set(claps.map(({ stroke }) => stroke.id)).size).toBe(
      claps.length,
    );
    for (const { at, stroke } of claps) {
      const meters = Math.hypot(stroke.x, UNDER, stroke.z);

      expect(at - stroke.startsAt).toBeCloseTo(meters / 335, 0);
    }
  });
});

describe("the helmet's cameras", () => {
  beforeEach(resetHelmet);

  it("are never both on", () => {
    toggleHelmet("nightView");
    toggleHelmet("thermalView");
    expect(useHelmet.getState()).toMatchObject({
      isNightView: false,
      isThermalView: true,
    });
    toggleHelmet("nightView");
    expect(useHelmet.getState()).toMatchObject({
      isNightView: true,
      isThermalView: false,
    });
  });

  it("are gone through by one button, and back to the bare eyes", () => {
    const seen = Array.from({ length: 3 }, () => {
      toggleHelmet(nextCamera());

      const { isNightView, isThermalView } = useHelmet.getState();

      return [isNightView, isThermalView];
    });

    expect(seen).toEqual([
      [true, false],
      [false, true],
      [false, false],
    ]);
  });

  it("bring back what light the night takes, and leave the day as it is", () => {
    suitSight(airAt("day", UNDER), false);
    expect(gain.toArray()).toEqual([1, 1, 1]);

    suitSight(airAt("night", UNDER), false);

    const byNight = gain.y;

    suitSight(airAt("nightStorm", UNDER), true);
    expect(byNight).toBeGreaterThan(3);
    expect(gain.y).toBeGreaterThan(byNight);
  });
});

describe("a wish for a sky", () => {
  it.each<Wish>([
    { type: "train", skill: "ace", battle: "bvr", sky: "night" },
    { type: "host", sky: "nightStorm" },
    { type: "playground", drill: "free", sky: "storm" },
  ])("is written and read again: $type", (wish) => {
    expect(readWish(writeWish(wish))).toEqual(wish);
  });

  it("is none for a ranked fight, whose sky is drawn", () => {
    expect(readWish("night-queue")).toBeNull();
    expect(writeWish({ type: "train", skill: "ace", sky: "day" })).toBe("ace");
  });
});
