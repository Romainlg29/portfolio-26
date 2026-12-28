import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Dogfight } from "@/dogfight/combat/Dogfight";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { PilotCamera } from "@/dogfight/scene/PilotCamera";

const FRAME_SECONDS = 1 / 60;
const SEAT = new Vector3(0, 1, -3.74);

const mind = (isCalm: boolean) =>
  vi.stubGlobal("matchMedia", () => ({ matches: isCalm }));

/** How far the seat is thrown at most, in metres and in degrees. */
const sitThrough = (seconds: number, isGunFiring = false) => {
  const own = new ShownJet();

  own.position.set(0, 60, 0);
  own.velocity.set(0, 0, -260);

  const fight = {
    combat: { own, shown: { own }, head: new HeadLook(), isGunFiring },
    rules: { groundHeight: () => 0 },
  } as unknown as Dogfight;
  const pilot = new PilotCamera(fight);
  const camera = new PerspectiveCamera();
  const most = { meters: 0, degrees: 0 };

  for (let passed = 0; passed < seconds; passed += FRAME_SECONDS) {
    // Half way a hit goes through the fuselage
    if (passed > seconds / 2) own.health = 60;
    pilot.place(camera, FRAME_SECONDS);

    const turned = 2 * Math.acos(Math.min(Math.abs(camera.quaternion.w), 1));

    most.meters = Math.max(most.meters, camera.position.distanceTo(SEAT));
    most.degrees = Math.max(most.degrees, (turned * 180) / Math.PI);
  }

  return most;
};

beforeEach(() => mind(false));
afterEach(() => vi.unstubAllGlobals());

it("shakes the seat, but never so much that the pilot can't aim", () => {
  const { meters, degrees } = sitThrough(8, true);

  expect(meters).toBeGreaterThan(0.0005);
  expect(meters).toBeLessThan(0.06);
  expect(degrees).toBeLessThan(1.5);
});

it("keeps the seat still for who asked for less motion", () => {
  mind(true);

  const { meters, degrees } = sitThrough(2, true);

  expect(meters).toBeCloseTo(0);
  expect(degrees).toBeCloseTo(0);
});
