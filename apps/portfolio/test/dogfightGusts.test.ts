import { PerspectiveCamera } from "three";
import { expect, it } from "vitest";
import type { Combat } from "@/dogfight/combat/Combat";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { Gusts } from "@/dogfight/scene/Gusts";

const FRAME_SECONDS = 1 / 60;
const FLIGHT_SECONDS = 20;

type Air = {
  gusts: number;
  isCalm?: boolean;
  isWorn?: boolean;
  isParked?: boolean;
};

/** How far the seat is thrown at most, in metres and in degrees. */
const sitThrough = ({
  gusts,
  isCalm = false,
  isWorn = false,
  isParked = false,
}: Air) => {
  const own = new ShownJet();

  own.position.set(0, 3000, 0);
  own.gusts = gusts;
  own.velocity.set(0, 0, isParked ? -0.04 : -260);

  const combat = {
    own,
    approach: { isOnWheels: isParked },
    shown: { own },
    head: isWorn ? { worn: {} } : new HeadLook(),
  } as unknown as Combat;
  const seat = new Gusts(combat, isCalm);
  const camera = new PerspectiveCamera();
  const most = { meters: 0, degrees: 0 };

  for (let passed = 0; passed < FLIGHT_SECONDS; passed += FRAME_SECONDS) {
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    seat.shake(camera, FRAME_SECONDS);

    const turned = 2 * Math.acos(Math.min(Math.abs(camera.quaternion.w), 1));

    most.meters = Math.max(most.meters, camera.position.length());
    most.degrees = Math.max(most.degrees, (turned * 180) / Math.PI);
  }

  return most;
};

it("shakes more in rough air, but the pilot can still aim", () => {
  const fair = sitThrough({ gusts: 0.4 });
  const storm = sitThrough({ gusts: 4.8 });

  expect(fair.meters).toBeGreaterThan(0);
  expect(storm.meters).toBeGreaterThan(fair.meters);
  expect(storm.meters).toBeLessThan(0.03);
  expect(storm.degrees).toBeLessThan(1.5);
});

it.each([{ isCalm: true }, { isWorn: true }, { isParked: true }])(
  "keeps the seat still for %o",
  (air) => {
    expect(sitThrough({ gusts: 4.8, ...air })).toEqual({
      meters: 0,
      degrees: 0,
    });
  },
);
