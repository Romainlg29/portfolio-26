import { PerspectiveCamera } from "three";
import { expect, it } from "vitest";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { Gusts } from "@/dogfight/scene/Gusts";

const FRAME_SECONDS = 1 / 60;
const FLIGHT_SECONDS = 20;

type Air = { height?: number; isCalm?: boolean; isWorn?: boolean };

/** How far the seat is thrown at most, in metres and in degrees. */
const sitThrough = ({ height = 3000, isCalm = false, isWorn = false }: Air) => {
  const own = new ShownJet();

  own.position.set(0, height, 0);
  own.velocity.set(0, 0, -260);

  const fight = {
    combat: { shown: { own }, head: isWorn ? { worn: {} } : new HeadLook() },
    rules: { groundHeight: () => 0 },
  } as unknown as Dogfight;
  const gusts = new Gusts(fight, isCalm);
  const camera = new PerspectiveCamera();
  const most = { meters: 0, degrees: 0 };

  for (let passed = 0; passed < FLIGHT_SECONDS; passed += FRAME_SECONDS) {
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    gusts.shake(camera, FRAME_SECONDS);

    const turned = 2 * Math.acos(Math.min(Math.abs(camera.quaternion.w), 1));

    most.meters = Math.max(most.meters, camera.position.length());
    most.degrees = Math.max(most.degrees, (turned * 180) / Math.PI);
  }

  return most;
};

it("shakes more near the ground, but the pilot can still aim", () => {
  const high = sitThrough({});
  const low = sitThrough({ height: 10 });

  expect(high.meters).toBeGreaterThan(0);
  expect(low.meters).toBeGreaterThan(high.meters);
  expect(low.meters).toBeLessThan(0.03);
  expect(low.degrees).toBeLessThan(1.5);
});

it.each([{ isCalm: true }, { isWorn: true }])(
  "keeps the seat still for %o",
  (air) => {
    expect(sitThrough({ height: 10, ...air })).toEqual({
      meters: 0,
      degrees: 0,
    });
  },
);
