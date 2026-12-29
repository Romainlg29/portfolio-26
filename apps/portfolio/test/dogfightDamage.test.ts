import { readFileSync } from "node:fs";
import type { Damage as Trails } from "@aeronautic/damage";
import { readCapture } from "@aeronautic/core";
import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { type Damage, NO_DAMAGE } from "@/dogfight/combat/parts";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { JetDamage } from "@/dogfight/scene/JetDamage";

const EYE = new Vector3(5000, 800, -3000);
const file = readFileSync(
  new URL("../public/models/jet.shape", import.meta.url),
);
const capture = readCapture(
  file.buffer.slice(
    file.byteOffset,
    file.byteOffset + file.byteLength,
  ) as ArrayBuffer,
);

const createDamage = () => {
  const damage = new JetDamage("high", capture);
  const trails = damage.object.userData.damage as Trails;
  const jet = new ShownJet();

  jet.isSeen = true;
  jet.position.set(5000, 900, -3300);
  jet.velocity.set(0, 0, -250);

  return {
    damage,
    trails,
    jet,
    addPoint: vi.spyOn(trails, "addPoint"),
    hurt: (hurt: Partial<Damage>) => {
      jet.damage = { ...NO_DAMAGE, ...hurt };
      damage.follow(jet, EYE, 1, true);
    },
  };
};

it("has the shape of the jet that is drawn", () => {
  const { airframe, engines, frame } = capture;

  expect(airframe.spanMeters).toBeCloseTo(13.6, 0);
  expect(airframe.fuselageLengthMeters).toBeCloseTo(16.9, 0);
  expect(engines).toHaveLength(2);
  expect(frame.forward).toEqual([0, 0, -1]);
});

describe("a jet that burns", () => {
  it("does so from where it was hit, if that is over the fire", () => {
    const { damage, addPoint, hurt } = createDamage();

    damage.strike([-0.9, 0.5, 5]);
    hurt({ fires: [0.5, 0, 0] });

    expect(addPoint).toHaveBeenCalledTimes(1);
    expect(addPoint.mock.lastCall![0]).toMatchObject({
      at: [-0.9, 0.5, 5],
      fire: 0.5,
    });
  });

  it("does so over the fire, if it was hit elsewhere", () => {
    const { damage, addPoint, hurt } = createDamage();

    damage.strike([5, 0, 5]);
    hurt({ fires: [0, 1, 0] });

    const [x, , z] = addPoint.mock.lastCall![0].at as [number, number, number];

    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(1.5);
    expect(z).toBeLessThan(7);
  });

  it("is one fire until it is put out, and only smokes on in the air", () => {
    const { trails, addPoint, hurt } = createDamage();

    hurt({ fires: [0.2, 0, 0] });
    hurt({ fires: [0.9, 0, 0] });
    expect(addPoint).toHaveBeenCalledTimes(1);
    expect(trails.state.points).toBe(1);

    hurt({});
    expect(trails.state).toEqual({ points: 0, trails: 1 });
  });

  it("leaves its smoke where it was lost, while the picture moves on", () => {
    const { damage, trails, jet, hurt } = createDamage();
    const later = EYE.clone().add(new Vector3(0, 0, -100));

    hurt({ fires: [1, 0, 0] });
    jet.isSeen = false;
    jet.position.set(0, 0, 0);
    damage.follow(jet, later, 1, true);

    expect(trails.state.points).toBe(0);
    expect(trails.flight!.values.airspeedMetersPerSecond).toBe(0);
    expect(damage.object.position.toArray()).toEqual([0, 100, -200]);
  });

  it("takes its smoke away with the moment that was shown", () => {
    const { damage, trails, hurt } = createDamage();

    hurt({ fires: [1, 0, 1] });
    damage.clear();

    expect(trails.state).toEqual({ points: 0, trails: 0 });
  });
});
