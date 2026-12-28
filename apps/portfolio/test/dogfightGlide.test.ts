import { Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { glideJet, glidePlace } from "@/dogfight/replay/glide";

/** As far apart as the rules record. */
const SECONDS = 1 / 15;
const SHARES = [0, 0.25, 0.5, 0.75, 1];

/** A jet that rolls to the right and pulls up as it does, without end. */
const flownAt = (seconds: number): ShownJet => {
  const jet = new ShownJet();
  const rates = { up: 0.5, right: 3 };
  const axis = new Vector3(rates.up, 0, -rates.right);
  const speed = axis.length();

  jet.position.set(0, 40 * seconds ** 2, -250 * seconds);
  jet.velocity.set(0, 80 * seconds, -250);
  jet.rates.set(rates.up, rates.right, 0);
  jet.attitude.setFromAxisAngle(axis.normalize(), speed * seconds);

  return jet;
};

describe("a jet between two recorded frames", () => {
  it("is where it flew, turned as it was", () => {
    const [before, after] = [flownAt(1), flownAt(1 + SECONDS)];
    const jet = new ShownJet();

    for (const share of SHARES) {
      const flown = flownAt(1 + share * SECONDS);

      glideJet(jet, before, after, { share, seconds: SECONDS });
      expect(jet.position.distanceTo(flown.position)).toBeLessThan(1e-6);
      expect(jet.attitude.angleTo(flown.attitude)).toBeLessThan(1e-6);
    }
  });

  it("turns the short way when the second frame has the same turn negated", () => {
    const [before, after] = [flownAt(1), flownAt(1 + SECONDS)];
    const negated = after.attitude.toArray().map((part) => -part);
    const jet = new ShownJet();

    after.attitude.copy(new Quaternion().fromArray(negated));
    glideJet(jet, before, after, { share: 0.5, seconds: SECONDS });
    expect(
      jet.attitude.angleTo(flownAt(1 + SECONDS / 2).attitude),
    ).toBeLessThan(1e-6);
  });
});

describe("the way through a frame", () => {
  it("has no jerk where one pair of frames meets the next", () => {
    const step = 1e-4;
    // Round a circle, so that each pair is a corner to straight lines
    const at = (seconds: number) => ({
      position: new Vector3(Math.cos(seconds), Math.sin(seconds), 0),
      velocity: new Vector3(-Math.sin(seconds), Math.cos(seconds), 0),
    });
    const [first, middle, last] = [at(0), at(0.5), at(1)];
    const [before, after] = [new Vector3(), new Vector3()];

    glidePlace(before, first, middle, { share: 1 - step, seconds: 0.5 });
    glidePlace(after, middle, last, { share: step, seconds: 0.5 });

    const arriving = middle.position.clone().sub(before);
    const leaving = after.sub(middle.position);

    expect(arriving.angleTo(leaving)).toBeLessThan(0.001);
    expect(arriving.length()).toBeCloseTo(leaving.length(), 7);
  });
});
