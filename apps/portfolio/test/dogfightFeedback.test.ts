import { describe, expect, it } from "vitest";
import { Quaternion, Vector3 } from "three";
import type { Combat } from "@/dogfight/combat/Combat";
import { HoldSign } from "@/dogfight/hud/HoldSign";
import type { Scope } from "@/dogfight/hud/Scope";
import type { View } from "@/dogfight/net/messages";
import { bearingOf } from "@/dogfight/sound/bearingOf";

const UP = new Vector3(0, 1, 0);

describe("the sign that fire is held", () => {
  const viewOf = (isFireHeld: boolean) => ({ isFireHeld }) as View;
  const saidBy = (sign: HoldSign, view: View): readonly string[] => {
    const words: string[] = [];
    const scope = { text: (word: string) => void words.push(word) };

    sign.paint(scope as unknown as Scope, view);

    return words;
  };

  it("says so, and then says for a moment that the fight is on", () => {
    const sign = new HoldSign();

    sign.advance(viewOf(true), 0.1);
    expect(saidBy(sign, viewOf(true))).toEqual(["HOLD FIRE"]);

    sign.advance(viewOf(false), 0.1);
    expect(saidBy(sign, viewOf(false))).toEqual(["FIGHT'S ON"]);

    sign.advance(viewOf(false), 3);
    expect(saidBy(sign, viewOf(false))).toEqual([]);
  });

  it("says nothing in a fight that is free from the start", () => {
    const sign = new HoldSign();

    sign.advance(viewOf(false), 0.1);
    expect(saidBy(sign, viewOf(false))).toEqual([]);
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
