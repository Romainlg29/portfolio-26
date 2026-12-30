import { Vector3 } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Falling, PieceName } from "@/dogfight/combat/Falling";
import type { Airframe } from "@/dogfight/combat/parts";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { Wreckage } from "@/dogfight/combat/Wreckage";
import type { GroundHeight } from "@/dogfight/combat/wreckOf";
import { WreckFire } from "@/dogfight/scene/WreckFire";
import { SeenParticles } from "./seenParticles";

const FRAME = 1 / 60;
const LEFT_GONE: Airframe = [0, 1, 1, 1, 1];
const overSea: GroundHeight = () => 0;
const overLand: GroundHeight = () => 200;

const createJet = (y: number): ShownJet => {
  const jet = new ShownJet();

  jet.isSeen = true;
  jet.position.set(100, y, 0);
  jet.velocity.set(0, 0, -250);

  return jet;
};

/** The other jet, and what there is of it in the air. */
const setUp = (groundHeight: GroundHeight, y = 3000) => {
  const onLand = vi.fn<(falling: Falling) => void>();
  const wreckage = new Wreckage(groundHeight, onLand);
  const shown = {
    own: createJet(3000),
    foe: createJet(y),
    missiles: new Map(),
  };

  return {
    onLand,
    wreckage,
    shown,
    pieceOf: (name: PieceName) =>
      wreckage.pieces.find(
        ({ who, falling }) => who === "foe" && falling.name === name,
      )!.falling,
    there: () =>
      wreckage.pieces
        .filter(({ falling }) => falling.isThere)
        .map(({ who, falling }) => `${who} ${falling.name}`),
    pass: (seconds: number) => {
      for (let now = 0; now < seconds; now += FRAME) {
        wreckage.advance(shown, FRAME);
      }
    },
  };
};

type Scene = ReturnType<typeof setUp>;

const blowUp = ({ wreckage, shown }: Scene): void => {
  shown.foe.isSeen = false;
  wreckage.breakUp("foe", shown.foe);
};

describe("a jet that blows up in the air", () => {
  it("goes on in pieces from where it was, instead of being gone", () => {
    const scene = setUp(overSea);

    blowUp(scene);
    expect(scene.there()).toEqual([
      "foe body",
      "foe nose",
      "foe leftWing",
      "foe rightWing",
    ]);
    for (const { falling } of scene.wreckage.pieces) {
      if (!falling.isThere) continue;

      expect(
        falling.position.distanceTo(scene.shown.foe.position),
      ).toBeLessThan(9);
    }
  });

  it("falls behind and comes down, its wings slower than its body", () => {
    const scene = setUp(overSea);

    blowUp(scene);
    scene.pass(4);

    const body = scene.pieceOf("body");
    const wing = scene.pieceOf("leftWing");

    expect(body.position.y).toBeLessThan(2960);
    expect(body.position.z).toBeLessThan(wing.position.z);
    expect(wing.position.z).toBeGreaterThan(-250 * 4);
    expect(wing.velocity.y).toBeGreaterThan(body.velocity.y);
    expect(body.fire).toBeGreaterThan(0.8);
    expect(wing.fire).toBeCloseTo(0, 1);
  });

  it("does not grow a wing again that it had lost before", () => {
    const scene = setUp(overSea);

    scene.pass(0.1);
    scene.shown.foe.airframe = LEFT_GONE;
    scene.pass(1);
    expect(scene.there()).toEqual(["foe leftWing"]);

    const lostAt = scene.pieceOf("leftWing").position.clone();

    scene.shown.foe.position.z = -2000;
    blowUp(scene);
    expect(scene.pieceOf("leftWing").position).toEqual(lostAt);
    expect(scene.there()).toHaveLength(4);
  });

  it("is gone with what is shown next", () => {
    const scene = setUp(overSea);

    blowUp(scene);
    scene.wreckage.clear();
    expect(scene.there()).toHaveLength(0);
  });
});

describe("a wing that was shot off", () => {
  it("falls, without a fire of its own", () => {
    const scene = setUp(overSea);

    scene.pass(0.1);
    scene.shown.foe.airframe = LEFT_GONE;
    scene.pass(0.1);
    expect(scene.there()).toEqual(["foe leftWing"]);
    expect(scene.pieceOf("leftWing").fire).toBe(0);
  });

  it("loses its tip and its edge before, and falls without them", () => {
    const scene = setUp(overSea);

    scene.pass(0.1);
    scene.shown.foe.airframe = [0.5, 1, 1, 1, 1];
    scene.pass(0.1);
    expect(scene.there()).toEqual(["foe leftTip"]);

    scene.shown.foe.airframe = [0.2, 1, 1, 1, 1];
    scene.pass(0.1);
    expect(scene.there()).toEqual(["foe leftTip", "foe leftEdge"]);
    expect([...scene.pieceOf("leftEdge").lacks]).toContain("leftTip");

    scene.shown.foe.airframe = LEFT_GONE;
    scene.pass(0.1);
    expect(scene.there()).toHaveLength(3);
    expect(scene.pieceOf("leftWing").lacks).toEqual(
      new Set(["leftTip", "leftEdge", "leftRudder"]),
    );
  });

  it("takes along what hangs from it when it goes at once", () => {
    const scene = setUp(overSea);

    scene.pass(0.1);
    scene.shown.foe.airframe = LEFT_GONE;
    scene.pass(0.1);
    expect(scene.pieceOf("leftWing").lacks.size).toBe(0);
  });

  it("does not fall again if the jet was not seen with it", () => {
    const scene = setUp(overSea);

    scene.shown.foe.airframe = LEFT_GONE;
    scene.pass(0.1);
    expect(scene.there()).toHaveLength(0);
  });
});

describe("where a wreck comes down", () => {
  it("lies on the land and burns", () => {
    const scene = setUp(overLand, 500);

    blowUp(scene);
    scene.pass(40);

    const body = scene.pieceOf("body");
    const up = new Vector3(0, 1, 0).applyQuaternion(body.attitude);

    expect(scene.onLand).toHaveBeenCalledTimes(4);
    expect(scene.there()).toHaveLength(4);
    expect(body.isLying).toBe(true);
    expect(body.position.y).toBeGreaterThan(200);
    expect(body.position.y).toBeLessThan(202);
    expect(up.y).toBeGreaterThan(0.95);
    expect(body.fire).toBeGreaterThan(0);
  });

  it("goes under in the sea, and burns no more", () => {
    const scene = setUp(overSea, 500);

    blowUp(scene);
    scene.pass(40);
    expect(scene.onLand).toHaveBeenCalledTimes(4);
    expect(scene.there()).toHaveLength(0);
    expect(scene.pieceOf("body").fire).toBe(0);
  });

  it("is at once where a jet flew into the ground, with the rest thrown on", () => {
    const scene = setUp(overLand, 205);

    blowUp(scene);
    scene.pass(FRAME);
    expect(scene.pieceOf("body").isLying).toBe(true);
    expect(scene.onLand).toHaveBeenCalledTimes(1);

    scene.pass(1);
    expect(scene.pieceOf("nose").position.y).toBeGreaterThan(205);
    expect(scene.pieceOf("nose").position.z).toBeLessThan(-30);
  });
});

describe("the fire of a wreck", () => {
  const blasts = { explode: vi.fn(), clear: vi.fn() };

  beforeEach(() => blasts.explode.mockClear());

  const createFire = () => {
    const particles = new SeenParticles(8);
    const fire = new WreckFire(particles, blasts, 8);

    return { particles, fire };
  };

  it("trails all along its way down, and rises from where it lies", () => {
    const scene = setUp(overLand, 500);
    const { particles, fire } = createFire();

    blowUp(scene);
    scene.pass(1);
    fire.burn(scene.wreckage, 0.1);
    expect(particles.puffs.length).toBeGreaterThan(5);

    scene.pass(30);
    particles.puffs.length = 0;
    fire.burn(scene.wreckage, 2);
    expect(particles.puffs.length).toBeGreaterThan(5);
    for (const { velocity } of particles.puffs) {
      expect(velocity.y).toBeGreaterThan(0);
    }
  });

  it("goes off once more on land, and only splashes in the sea", () => {
    const scene = setUp(overLand, 500);
    const { particles, fire } = createFire();
    const body = scene.pieceOf("body");

    body.isLying = true;
    fire.land(body);
    expect(blasts.explode).toHaveBeenCalledOnce();

    particles.puffs.length = 0;
    body.isLying = false;
    fire.land(body);
    expect(blasts.explode).toHaveBeenCalledOnce();
    expect(particles.puffs.length).toBeGreaterThan(0);
    for (const { velocity } of particles.puffs) {
      expect(velocity.y).toBeGreaterThanOrEqual(0);
    }
  });
});
