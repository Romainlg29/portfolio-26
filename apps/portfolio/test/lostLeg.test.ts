import { Object3D, Vector3 } from "three";
import { expect, it } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { LostLeg } from "@/dogfight/scene/LostLeg";

const FRAME = 1 / 60;
const GROUND_METERS = 40;
const ground = () => GROUND_METERS;

/** A jet that rolls at landing speed, and one leg in its model. */
const createLeg = () => {
  const model = new Object3D();
  const hull = new Object3D();
  const bone = new Object3D();
  const jet = new ShownJet();

  hull.position.set(0, 0.5, 1);
  bone.position.set(-1.4, -1, 1.5);
  hull.add(bone);
  model.add(hull);
  jet.position.set(500, GROUND_METERS + 2.4, -300);
  jet.velocity.set(0, 0, -60);

  const leg = new LostLeg(bone, model);

  /** Where the leg is in the world, as it is drawn. */
  const place = (): Vector3 => {
    model.position.copy(jet.position);
    model.quaternion.copy(jet.attitude);
    model.updateMatrixWorld(true);

    return bone.getWorldPosition(new Vector3());
  };

  const roll = (isLost: boolean, seconds: number): void => {
    for (let left = seconds; left > 0; left -= FRAME) {
      jet.position.addScaledVector(jet.velocity, FRAME);
      leg.follow(isLost, jet, ground, FRAME);
    }
  };

  return { bone, jet, leg, place, roll };
};

it("stays behind on the ground once it has broken off", () => {
  const { jet, place, roll } = createLeg();

  roll(true, FRAME);
  expect(place().distanceTo(jet.position)).toBeLessThan(5);
  roll(true, 3);

  const { y, z } = place();

  expect(z).toBeGreaterThan(jet.position.z + 20);
  expect(y).toBeGreaterThan(GROUND_METERS);
  expect(y).toBeLessThan(GROUND_METERS + 5);
});

it("is back in its place with new legs", () => {
  const { bone, roll } = createLeg();

  roll(true, 2);
  roll(false, FRAME);

  expect(bone.position.toArray()).toEqual([-1.4, -1, 1.5]);
  expect(bone.scale.x).toBeCloseTo(1);
});

it("is not seen where it was gone from the first", () => {
  const { bone, jet, leg } = createLeg();

  leg.follow(true, jet, ground, 0);
  leg.follow(true, jet, ground, FRAME);

  expect(bone.scale.x).toBeLessThan(0.01);
});
