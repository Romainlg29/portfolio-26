import { describe, expect, it } from "vitest";
import type { Airframe } from "@/dogfight/combat/parts";
import { NO_DAMAGE } from "@/dogfight/combat/parts";
import { ScarMap } from "@/dogfight/combat/ScarMap";
import { Scars } from "@/dogfight/combat/Scars";
import { ShownJet } from "@/dogfight/combat/ShownFight";

const HOLE = 0.5;

const createScene = () => {
  const jet = new ShownJet();
  const shown = { own: jet, foe: new ShownJet(), missiles: new Map() };
  const scars = new Scars();

  jet.isSeen = true;

  return {
    jet,
    scars,
    pass: (seconds: number) => scars.advance(shown, seconds),
    /** How much of the skin is open, and how much is black, in texels */
    marks: () => {
      const texels = scars.of("own")?.image as { data: Uint8Array } | undefined;
      let [holes, soot] = [0, 0];

      for (let at = 0; at < (texels?.data.length ?? 0); at += 2) {
        if (texels!.data[at]! > HOLE * 255) holes += 1;
        if (texels!.data[at + 1]! > 0) soot += 1;
      }

      return { holes, soot };
    },
  };
};

describe("a map of scars", () => {
  it("is open where a round went in, and nowhere else", () => {
    const map = new ScarMap();

    map.pierce(-4, 3, 0.15, 1);
    expect(map.read(-4, 3).hole).toBeGreaterThan(0.9);
    expect(map.read(-4.5, 3).hole).toBe(0);
    expect(map.read(4, 3).hole).toBe(0);
  });

  it("has the wind blow soot back over the skin", () => {
    const map = new ScarMap();

    map.scorch(0, 0, 0.5, 0.8);
    expect(map.read(0, 0.9).soot).toBeGreaterThan(0);
    expect(map.read(0, -0.9).soot).toBe(0);
  });

  it("takes what strikes the very edge of it, and beside it", () => {
    const map = new ScarMap();

    expect(() => {
      map.pierce(7, 9, 0.2, 1);
      map.scorch(-20, -20, 1, 1);
    }).not.toThrow();
    expect(map.read(-6.99, -8.99).soot).toBe(0);
  });
});

describe("what struck a jet", () => {
  it("is not to be seen on one that is whole", () => {
    const { scars, pass } = createScene();

    pass(1);
    expect(scars.of("own")).toBeNull();
  });

  it("is a hole for a round, and many for a warhead", () => {
    const [byGun, byMissile] = [createScene(), createScene()];

    byGun.scars.strike("own", { weapon: "gun", damage: 12, place: [-4, 0, 3] });
    byMissile.scars.strike("own", {
      weapon: "shortRange",
      damage: 60,
      place: [-3, 0, 3],
    });
    expect(byGun.marks().holes).toBeGreaterThan(0);
    expect(byMissile.marks().holes).toBeGreaterThan(byGun.marks().holes * 4);
    expect(byGun.scars.of("foe")).toBeNull();
  });

  it("is made up for a jet that comes into sight hurt, the same each time", () => {
    const [one, another] = [createScene(), createScene()];
    const hurt: Airframe = [0.4, 1, 1, 1, 1];

    for (const { jet, pass } of [one, another]) {
      jet.airframe = hurt;
      pass(0.1);
    }
    expect(one.marks().holes).toBeGreaterThan(0);
    expect(one.marks()).toEqual(another.marks());
  });

  it("is gone once it is repaired", () => {
    const { jet, scars, pass } = createScene();

    jet.health = 60;
    pass(0.1);
    scars.strike("own", { weapon: "gun", damage: 12, place: [0, 0, 0] });
    pass(0.1);
    expect(scars.of("own")).not.toBeNull();

    jet.health = 100;
    pass(0.1);
    expect(scars.of("own")).toBeNull();
  });

  it("gets blacker as long as it burns", () => {
    const { jet, marks, pass } = createScene();

    jet.damage = { ...NO_DAMAGE, fires: [1, 0, 0] };
    for (let step = 0; step < 10; step += 1) pass(0.2);
    expect(marks().soot).toBeGreaterThan(0);
    expect(marks().holes).toBe(0);
  });
});
