import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import type { Combat } from "@/dogfight/combat/Combat";
import { HitMark } from "@/dogfight/hud/HitMark";
import type { Scope } from "@/dogfight/hud/Scope";
import { bearingOf } from "@/dogfight/sound/bearingOf";

const UP = new Vector3(0, 1, 0);

/** How many lines and words a mark draws just now. */
const drawnBy = (mark: HitMark) => {
  const drawn = { lines: 0, words: 0 };
  const scope = {
    middleX: 0,
    middleY: 0,
    scale: 1,
    line: () => void (drawn.lines += 1),
    text: () => void (drawn.words += 1),
  } as unknown as Scope;

  mark.paint(scope, { view: null, toFoe: new Vector3() } as Combat);

  return drawn;
};

describe("the mark of a hit", () => {
  const hit = (on: "one" | "two", weapon: "gun" | "longRange") =>
    ({ type: "hit", on, weapon, damage: 10 }) as const;

  it("shows the visitor's hits, and not those on them", () => {
    const mark = new HitMark();

    mark.take(hit("one", "gun"), "one");
    expect(drawnBy(mark).lines).toBe(0);

    mark.take(hit("two", "gun"), "one");
    expect(drawnBy(mark)).toEqual({ lines: 4, words: 0 });

    mark.advance(0.5);
    expect(drawnBy(mark).lines).toBe(0);
  });

  it("leaves a missile's hit there when rounds strike after it", () => {
    const mark = new HitMark();

    mark.take(hit("two", "longRange"), "one");
    mark.advance(0.3);
    mark.take(hit("two", "gun"), "one");

    expect(drawnBy(mark).words).toBe(1);
  });
});

describe("what the other jet has lost", () => {
  const wingless = [0, 1, 1, 1, 1] as const;

  it("is said once, and again only in another fight", () => {
    const mark = new HitMark();

    mark.watch([0.4, 1, 1, 1, 1]);
    expect(drawnBy(mark).words).toBe(0);

    mark.watch(wingless);
    mark.advance(0.5);
    expect(drawnBy(mark).words).toBe(1);

    mark.advance(2);
    mark.watch(wingless);
    expect(drawnBy(mark).words).toBe(0);

    mark.reset();
    mark.watch(wingless);
    expect(drawnBy(mark).words).toBe(1);
  });
});

describe("the side a sound comes from", () => {
  const seat = (jetYaw: number, headYaw: number) => ({
    own: { attitude: new Quaternion().setFromAxisAngle(UP, jetYaw) },
    head: { attitude: new Quaternion().setFromAxisAngle(UP, headYaw) },
  });
  const bearing = (towards: Vector3, jetYaw = 0, headYaw = 0) =>
    bearingOf(towards, seat(jetYaw, headYaw) as Combat);

  it("goes by where the jet and the head point", () => {
    const right = new Vector3(500, 0, 0);

    expect(bearing(right)).toBeGreaterThan(0.8);
    expect(bearing(right, -Math.PI / 2)).toBeCloseTo(0);
    expect(bearing(right, 0, -Math.PI / 2)).toBeCloseTo(0);
    expect(bearing(right, Math.PI)).toBeLessThan(-0.8);
    expect(bearing(new Vector3())).toBe(0);
  });
});
