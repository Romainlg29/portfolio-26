import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import type { InFull, Theatre } from "@/dogfight/replay/Theatre";
import { BoomEar } from "@/dogfight/scene/BoomEar";
import { SonicBooms } from "@/dogfight/scene/SonicBooms";
import { type Boom, boomShareOf } from "@/dogfight/sound/boom";

const FRAME = 1 / 60;
const METERS_UP = 1000;

type Pass = {
  speed?: number;
  /** How far beside its way it is heard */
  aside?: number;
  wind?: [number, number, number];
  /** How fast who hears it moves, along the way of the jet */
  earSpeed?: number;
  /** After so many seconds the picture is another */
  cutAfter?: number;
};

type Heard = { seconds: number; boom: Boom; jet: Vector3 };

/** Has a jet fly north, by an ear that it passes after five seconds. */
const passBy = ({
  speed = 420,
  aside = 300,
  wind = [0, 0, 0],
  earSpeed = 0,
  cutAfter = Infinity,
}: Pass): Heard[] => {
  const jet = new ShownJet();
  const ear = new Vector3(aside, METERS_UP, 0);
  const boomEar = new BoomEar();
  const heard: Heard[] = [];
  let hasCut = false;

  jet.isSeen = true;
  jet.position.set(0, METERS_UP, speed * 5);
  jet.velocity.set(0, 0, -speed);
  jet.wind.fromArray(wind);
  for (let seconds = 0; seconds < 12; seconds += FRAME) {
    jet.position.addScaledVector(jet.velocity, FRAME);
    ear.z -= earSpeed * FRAME;
    if (!hasCut && seconds > cutAfter) {
      hasCut = true;
      ear.z += 3000;
    }

    const boom = boomEar.follow(jet, ear, FRAME);

    if (boom) heard.push({ seconds, boom, jet: jet.position.clone() });
  }

  return heard;
};

describe("a jet faster than sound", () => {
  it("is heard once, after it went by, from where it was", () => {
    const heard = passBy({});

    expect(heard).toHaveLength(1);

    const [{ seconds, boom, jet }] = heard as [Heard];

    // By then it is past, and further on than where the sound comes from
    expect(seconds).toBeGreaterThan(5);
    expect(seconds).toBeLessThan(6);
    expect(boom.from.x).toBeCloseTo(-300, 0);
    expect(boom.from.z).toBeGreaterThan(0);
    expect(jet.z).toBeLessThan(0);
  });

  it("is fainter and later from afar", () => {
    const [near] = passBy({ aside: 100 }) as [Heard];
    const [far] = passBy({ aside: 1500 }) as [Heard];

    expect(far.seconds).toBeGreaterThan(near.seconds + 1);
    expect(boomShareOf(far.boom)).toBeLessThan(boomShareOf(near.boom) / 2);
    expect(boomShareOf(near.boom)).toBeLessThanOrEqual(1);
  });

  it("is not heard by who flies along with it", () => {
    expect(passBy({ earSpeed: 420, aside: 30 })).toHaveLength(0);
  });

  it("is not heard for the picture being cut to where its shock was", () => {
    expect(passBy({ cutAfter: 3 })).toHaveLength(0);
  });
});

describe("a slower jet", () => {
  it("has no boom", () => {
    expect(passBy({ speed: 300 })).toHaveLength(0);
  });

  it("is what its way through the air says, and not that over the ground", () => {
    expect(passBy({ speed: 350, wind: [0, 0, -40] })).toHaveLength(0);
    expect(passBy({ speed: 325, wind: [0, 0, 40] })).toHaveLength(1);
  });
});

describe("what a boom does to the picture", () => {
  /** Films from beside the way of a jet, in the world that goes by the visitor's. */
  const film = ({ isCalm = false, isHeld = false }) => {
    const own = new ShownJet();
    const foe = new ShownJet();
    const tellBoom = vi.fn<(boom: Boom) => void>();
    const theatre = {
      shown: { own },
      jetOf: (inFull: InFull) => (inFull === "own" ? own : foe),
      tellBoom,
    } as unknown as Theatre;
    const booms = new SonicBooms(theatre, isCalm);
    const camera = new PerspectiveCamera();
    let degrees = 0;

    foe.isSeen = true;
    foe.position.set(-60, METERS_UP, 800);
    foe.velocity.set(0, 0, -420);
    own.position.set(0, METERS_UP, 0);
    for (let seconds = 0; seconds < 6; seconds += FRAME) {
      foe.position.addScaledVector(foe.velocity, FRAME);
      booms.release();
      camera.position.set(0, 2, 0);
      camera.quaternion.identity();
      booms.follow(camera, FRAME, isHeld);
      degrees = Math.max(
        degrees,
        (camera.quaternion.angleTo(new Quaternion()) * 180) / Math.PI,
      );
    }

    return { tellBoom, degrees, camera };
  };

  it("is a small jolt that dies out", () => {
    const { tellBoom, degrees, camera } = film({});

    expect(tellBoom).toHaveBeenCalledTimes(1);
    expect(degrees).toBeGreaterThan(0.2);
    expect(degrees).toBeLessThan(1.5);
    expect(camera.position.y).toBeCloseTo(2, 3);
  });

  it.each([{ isCalm: true }, { isHeld: true }])(
    "is nothing for %o, who still hears it",
    (watching) => {
      const { tellBoom, degrees } = film(watching);

      expect(degrees).toBe(0);
      expect(tellBoom).toHaveBeenCalledTimes(1);
    },
  );
});
