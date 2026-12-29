import type { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import type { Particles } from "@/dogfight/scene/Particles";
import { SeaSkimming } from "@/dogfight/scene/SeaSkimming";
import { mistOf, skimmingOf } from "@/dogfight/scene/skimming";

const LOW = { heightMeters: 8, speedMetersPerSecond: 260, throttle: 1 };

describe("how much a jet stirs up the sea", () => {
  it("grows lower, faster and with reheat", () => {
    const strength = skimmingOf(LOW);

    expect(skimmingOf({ ...LOW, heightMeters: 20 })).toBeLessThan(strength);
    expect(skimmingOf({ ...LOW, speedMetersPerSecond: 160 })).toBeLessThan(
      strength,
    );
    expect(skimmingOf({ ...LOW, throttle: 1.1 })).toBeGreaterThan(strength);
  });

  it("is nothing from high up or at a crawl, and never over 1", () => {
    expect(skimmingOf({ ...LOW, heightMeters: 40 })).toBe(0);
    expect(skimmingOf({ ...LOW, speedMetersPerSecond: 60 })).toBe(0);
    expect(
      skimmingOf({
        heightMeters: -1,
        speedMetersPerSecond: 900,
        throttle: 2,
      }),
    ).toBe(1);
  });

  it("has mist only when really low", () => {
    expect(mistOf(LOW)).toBeGreaterThan(0);
    expect(mistOf({ ...LOW, heightMeters: 20 })).toBe(0);
  });
});

describe("a low pass", () => {
  /** Flies one jet for a second, and counts the puffs of spray and mist. */
  const fly = (land: number, hasSpray = true) => {
    const heights: number[] = [];
    const particles = {
      emit: (_kind: unknown, { y }: Vector3) => void heights.push(y),
    } as unknown as Particles;
    const sea = new SeaSkimming(particles, () => land, {
      wakePieces: 64,
      sprayEveryMeters: 6,
    });

    sea.hasSpray = hasSpray;

    const own = new ShownJet();
    const fight = { own, foe: new ShownJet(), missiles: new Map() };

    own.isSeen = true;
    own.velocity.set(0, 0, -250);
    own.position.set(0, 6, 0);
    own.throttle = 1;
    for (let frame = 0; frame < 60; frame += 1) {
      own.position.addScaledVector(own.velocity, 1 / 60);
      sea.follow(fight, 1 / 60, true);
    }

    return heights;
  };

  it("throws up spray over the sea, and none over land", () => {
    expect(fly(0).length).toBeGreaterThan(40);
    expect(fly(3)).toHaveLength(0);
  });

  it("throws up none but its wake where there is no room for it", () => {
    expect(fly(0, false)).toHaveLength(0);
  });
});
