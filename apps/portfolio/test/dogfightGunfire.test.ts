import type { BulletHit, BulletImpacts, Gunfire } from "@aeronautic/gunfire";
import { Quaternion, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { JetGun } from "@/dogfight/scene/JetGun";
import { Strikes } from "@/dogfight/scene/Strikes";

const EYE = new Vector3(5000, 800, -3000);
const FRAME = 1 / 60;

/** An island east of x = 6000 that rises by a half, with the sea round it. */
const groundHeight = (x: number): number => Math.max((x - 6000) / 2, 0);

const createStrikes = () => {
  const strikes = new Strikes("high", groundHeight);
  const impacts = strikes.object.userData.bulletImpacts as BulletImpacts;
  const hits: BulletHit[] = [];

  vi.spyOn(impacts, "hit").mockImplementation((hit) => void hits.push(hit));
  strikes.follow(EYE, FRAME, 1);

  return { strikes, hits };
};

/** From there to there in the world, as aeronautic asks: by the scene's places. */
const fly = (strikes: Strikes, from: Vector3, to: Vector3): boolean =>
  strikes.stopRound(from.clone().sub(EYE), to.clone().sub(EYE));

describe("a round", () => {
  it("flies on over the sea and the land", () => {
    const { strikes, hits } = createStrikes();

    expect(
      fly(strikes, new Vector3(5000, 30, 0), new Vector3(5020, 10, 0)),
    ).toBe(false);
    expect(
      fly(strikes, new Vector3(6100, 80, 0), new Vector3(6120, 70, 0)),
    ).toBe(false);
    expect(hits).toHaveLength(0);
  });

  it("ends in the sea with a splash, where it went in", () => {
    const { strikes, hits } = createStrikes();

    expect(
      fly(strikes, new Vector3(5000, 5, 0), new Vector3(5020, -15, 0)),
    ).toBe(true);

    const [{ surface, position }] = hits as [BulletHit];

    expect(surface).toBe("water");
    expect(Math.abs(position![0] - 5005)).toBeLessThan(1);
    expect(position![1]).toBe(0);
  });

  it("ends in the land with dust, off the way that faces", () => {
    const { strikes, hits } = createStrikes();

    expect(
      fly(strikes, new Vector3(6090, 50, 0), new Vector3(6110, 50, 0)),
    ).toBe(true);

    const [{ surface, position, normal }] = hits as [BulletHit];

    expect(surface).toBe("soil");
    expect(Math.abs(position![0] - 6100)).toBeLessThan(1);
    // Back to where it came from, and up twice as much
    expect(normal![0] / normal![1]).toBeCloseTo(-0.5);
  });
});

describe("a jet that is struck", () => {
  const createJet = (): ShownJet => {
    const jet = new ShownJet();

    jet.position.set(100, 500, 0);
    jet.velocity.set(-240, 0, 0);
    jet.attitude.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);

    return jet;
  };

  it("throws sparks from where it is as the frame is drawn", () => {
    const { strikes, hits } = createStrikes();
    const jet = createJet();

    strikes.strike(jet, [0, 1, -8]);
    expect(hits).toHaveLength(0);
    jet.position.x -= 4;
    strikes.follow(EYE, FRAME, 1);
    strikes.follow(EYE, FRAME, 1);

    expect(hits).toHaveLength(1);
    // Aeronautic flies them on by this frame, which is 4 m
    expect(hits[0]!.position).toEqual([
      expect.closeTo(92),
      expect.closeTo(501),
      expect.closeTo(0),
    ]);
    expect(hits[0]!.velocityMetersPerSecond).toEqual([-240, 0, 0]);
  });

  it("throws them up if nobody says where", () => {
    const { strikes, hits } = createStrikes();

    strikes.strike(createJet());
    strikes.follow(EYE, 0, 1);

    expect(hits[0]!.position).toEqual([100, 500, 0]);
    expect(hits[0]!.normal![1]).toBeCloseTo(1);
  });

  it("throws none once another moment is shown", () => {
    const { strikes, hits } = createStrikes();

    strikes.strike(createJet());
    strikes.clear();
    strikes.follow(EYE, FRAME, 1);

    expect(hits).toHaveLength(0);
  });
});

describe("the gun of a jet", () => {
  const createGun = () => {
    const gun = new JetGun("high", () => false);
    const gunfire = gun.object.userData.gunfire as Gunfire;
    const jet = new ShownJet();

    jet.isSeen = true;
    jet.position.copy(EYE).add(new Vector3(0, 10, -300));
    jet.attitude.copy(new Quaternion(0, 1, 0, 0));

    return { gun, jet, isFiring: () => gunfire.state.firing };
  };

  it("fires for as long as the trigger is held", () => {
    const { gun, jet, isFiring } = createGun();

    gun.follow(jet, EYE, 1, true);
    expect(isFiring()).toBe(false);

    jet.isFiring = true;
    gun.follow(jet, EYE, 1, true);
    expect(isFiring()).toBe(true);

    jet.isFiring = false;
    gun.follow(jet, EYE, 1, true);
    expect(isFiring()).toBe(false);
  });

  it("stops with a jet that is lost, or out of sight", () => {
    const { gun, jet, isFiring } = createGun();

    jet.isFiring = true;
    gun.follow(jet, EYE, 1, true);
    gun.follow(jet, EYE, 1, false);
    expect(isFiring()).toBe(false);

    gun.follow(jet, EYE, 1, true);
    jet.isSeen = false;
    gun.follow(jet, EYE, 1, true);
    expect(isFiring()).toBe(false);
  });

  it("is where the jet is, by the visitor's", () => {
    const { gun, jet } = createGun();

    gun.follow(jet, EYE, 1, true);

    expect(gun.object.position.toArray()).toEqual([0, 10, -300]);
  });
});
