import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { type Airframe, type Damage, NO_DAMAGE } from "@/dogfight/combat/parts";
import type { Who } from "@/dogfight/combat/seats";
import type { FightEvent } from "@/dogfight/net/messages";
import { Effects } from "@/dogfight/scene/Effects";
import { particleKinds } from "@/dogfight/scene/kinds";
import type { ParticleKind } from "@/dogfight/scene/Particles";
import { type Puff, SeenParticles } from "./seenParticles";

const METERS_PER_SECOND = 200;
const SMOKE_EVERY_METERS = 8;

const noBlasts = {
  explode: () => {},
  explodeJet: () => {},
  clear: () => {},
};
const noStrikes = { strike: () => {}, clear: () => {} };

type Hurt = { airframe?: Airframe; damage?: Partial<Damage>; health?: number };

const createJet = ({ airframe, damage, health }: Hurt = {}): ShownJet => {
  const jet = new ShownJet();

  jet.isSeen = true;
  jet.velocity.set(0, 0, -METERS_PER_SECOND);
  jet.airframe = airframe ?? jet.airframe;
  jet.damage = { ...NO_DAMAGE, ...damage };
  jet.health = health ?? jet.health;

  return jet;
};

/** What `Effects` leaves behind a jet: one that is drawn simply, or in full. */
const fly = (hurt: Hurt, frames = 60, inFull: Who = "jet3"): Puff[] => {
  const particles = new SeenParticles(8);
  const effects = new Effects(particles, noBlasts, noStrikes, {
    smokeEveryMeters: SMOKE_EVERY_METERS,
    hasWingVapour: () => true,
    hasTipVapour: () => false,
  });
  const foe = createJet(hurt);
  const shown = { own: new ShownJet(), foe, missiles: new Map() };

  for (let frame = 0; frame < frames; frame += 1) {
    foe.position.addScaledVector(foe.velocity, 1 / 60);
    effects.advance(shown, 1 / 60, false, inFull);
  }

  return particles.puffs;
};

const isFlame = ({ kind }: Puff): boolean => kind.color[0] > 1;
const smokeOf = (puffs: readonly Puff[]): Puff[] =>
  puffs.filter((puff) => !isFlame(puff));

const mean = (
  puffs: readonly Puff[],
  valueOf: (kind: ParticleKind) => number,
): number =>
  puffs.reduce((sum, { kind }) => sum + valueOf(kind), 0) / puffs.length;

const lightOf = ({ color }: ParticleKind): number => color[0];
const lifeOf = ({ lifeSeconds }: ParticleKind): number => lifeSeconds;
/** What it hides of the sky behind it. */
const densityOf = ({ glow }: ParticleKind): number => 1 - glow;
const growthOf = ({ growth }: ParticleKind): number => growth;

describe("what a damaged jet gives off", () => {
  it("is nothing while it is whole", () => {
    expect(fly({})).toHaveLength(0);
  });

  it("is nothing for holes in its skin, lost wings or little health", () => {
    expect(fly({ airframe: [0, 0.1, 1, 1, 0], health: 3 })).toHaveLength(0);
  });

  it("is flames and dark smoke where it burns", () => {
    const puffs = fly({ damage: { fires: [0, 1, 0] } });
    const smoke = smokeOf(puffs);

    expect(puffs.some((puff) => isFlame(puff))).toBe(true);
    expect(smoke.length).toBeGreaterThan(0);
    for (const { kind, position } of smoke) {
      expect(lightOf(kind)).toBeLessThan(0.1);
      expect(position.x).toBeGreaterThan(0);
    }
  });

  it("is thicker, darker and longer-lived smoke for a big fire", () => {
    const small = smokeOf(fly({ damage: { fires: [0.1, 0, 0] } }));
    const big = smokeOf(fly({ damage: { fires: [1, 0, 0] } }));

    expect(mean(big, densityOf)).toBeGreaterThan(mean(small, densityOf));
    expect(mean(big, lightOf)).toBeLessThan(mean(small, lightOf));
    expect(mean(big, lifeOf)).toBeGreaterThan(mean(small, lifeOf));
    expect(mean(big, growthOf)).toBeGreaterThan(mean(small, growthOf));
  });

  it("is only pale vapour that soon fades where fuel leaks", () => {
    const puffs = fly({ damage: { leaks: [1, 0, 0] } });

    expect(puffs.length).toBeGreaterThan(0);
    expect(puffs.some((puff) => isFlame(puff))).toBe(false);
    for (const { kind, position } of puffs) {
      expect(lightOf(kind)).toBeGreaterThan(0.3);
      expect(kind.lifeSeconds).toBeLessThan(2);
      expect(position.x).toBeLessThan(0);
    }
  });

  it("is no vapour from a tank whose fuel burns", () => {
    const puffs = fly({ damage: { fires: [0, 0, 1], leaks: [0, 0, 1] } });

    for (const { kind } of smokeOf(puffs)) {
      expect(lightOf(kind)).toBeLessThan(0.1);
    }
  });

  it("is a faint haze from a bad engine, and nothing once it stops", () => {
    const haze = fly({ airframe: [1, 1, 0.1, 1, 1] });

    expect(fly({ damage: { oil: [0.6, 1] } }).length).toBeGreaterThan(0);
    expect(fly({ damage: { oil: [0, 1] } })).toHaveLength(0);
    const soot = smokeOf(fly({ damage: { fires: [1, 0, 0] } }));

    expect(haze.length).toBeGreaterThan(0);
    expect(haze.some((puff) => isFlame(puff))).toBe(false);
    expect(mean(haze, densityOf)).toBeLessThan(mean(soot, densityOf) / 2);
    expect(fly({ airframe: [1, 1, 0.8, 1, 1] })).toHaveLength(0);
    expect(fly({ airframe: [1, 1, 0, 1, 1] })).toHaveLength(0);
  });

  it("is spaced by the way it flew, whatever the frame rate", () => {
    const seconds = 4;
    const puffs = smokeOf(fly({ damage: { fires: [1, 0, 0] } }, seconds * 60));
    const everyMeters = (METERS_PER_SECOND * seconds) / puffs.length;

    expect(everyMeters).toBeGreaterThan(SMOKE_EVERY_METERS * 0.35);
    expect(everyMeters).toBeLessThan(SMOKE_EVERY_METERS * 0.45);
  });
});

describe("what a jet drawn in full leaves in particles", () => {
  it("is only its leaks: `JetDamage` has the rest", () => {
    const burning = { damage: { fires: [1, 0, 0] } };
    const leaking = { damage: { fires: [1, 0, 0], leaks: [0, 1, 0] } };

    expect(fly(burning, 60, "foe")).toHaveLength(0);
    for (const { kind } of fly(leaking, 60, "foe")) {
      expect(lightOf(kind)).toBeGreaterThan(0.3);
    }
    expect(fly(leaking, 60, "foe").length).toBeGreaterThan(0);
  });
});

const strike = (hit: Partial<Extract<FightEvent, { type: "hit" }>>) => {
  const particles = new SeenParticles(8);
  const strikeJet = vi.fn();
  const effects = new Effects(
    particles,
    noBlasts,
    { ...noStrikes, strike: strikeJet },
    {
      smokeEveryMeters: SMOKE_EVERY_METERS,
      hasWingVapour: () => true,
      hasTipVapour: () => false,
    },
  );
  const own = createJet();

  own.position.set(100, 500, 0);
  // Turned to the left: what is ahead of it is at -x
  own.attitude.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  effects.show(
    { type: "hit", on: "one", weapon: "shortRange", damage: 5, ...hit },
    () => "own",
    { own, foe: new ShownJet(), missiles: new Map() },
  );

  return { puffs: particles.puffs, strikeJet, own };
};

describe("a hit", () => {
  it("of a missile shows where it struck, as the jet lies in the air", () => {
    for (const { position } of strike({ place: [0, 0, -8] }).puffs) {
      expect(position.distanceTo(new Vector3(92, 500, 0))).toBeLessThan(1e-6);
    }
  });

  it("shows at the middle of the jet if nobody says where", () => {
    for (const { position } of strike({}).puffs) {
      expect(position.distanceTo(new Vector3(100, 500, 0))).toBeLessThan(1e-6);
    }
  });

  it("of the gun is aeronautic's", () => {
    const { puffs, strikeJet, own } = strike({
      weapon: "gun",
      place: [0, 0, -8],
    });

    expect(puffs).toHaveLength(0);
    expect(strikeJet).toHaveBeenCalledWith(own, [0, 0, -8]);
  });
});

describe("a gun", () => {
  const fire = (inFull: "foe" | "jet3"): Puff[] => {
    const particles = new SeenParticles(8);
    const effects = new Effects(particles, noBlasts, noStrikes, {
      smokeEveryMeters: SMOKE_EVERY_METERS,
      hasWingVapour: () => true,
      hasTipVapour: () => false,
    });
    const foe = createJet();

    foe.isFiring = true;
    effects.advance(
      { own: createJet(), foe, missiles: new Map() },
      1 / 60,
      false,
      inFull,
    );

    return particles.puffs;
  };

  it("is of particles for a jet that is drawn simply, and only for that", () => {
    expect(fire("jet3").length).toBeGreaterThan(0);
    expect(fire("foe")).toHaveLength(0);
  });
});

describe("the vapour of a hard turn", () => {
  const turn = (isFromSeat: boolean): ParticleKind[] => {
    const particles = new SeenParticles(64);
    const effects = new Effects(particles, noBlasts, noStrikes, {
      smokeEveryMeters: SMOKE_EVERY_METERS,
      hasWingVapour: () => true,
      hasTipVapour: () => false,
    });
    const own = createJet();

    own.loadFactor = 8;
    effects.advance(
      { own, foe: new ShownJet(), missiles: new Map() },
      1 / 60,
      isFromSeat,
    );

    return particles.puffs.map(({ kind }) => kind);
  };

  it("trails from both tips, seen from the seat or from outside", () => {
    for (const isFromSeat of [true, false]) {
      const tips = turn(isFromSeat).filter(
        ({ lifeSeconds }) =>
          lifeSeconds === particleKinds.tipVapour.lifeSeconds,
      );

      expect(tips).toHaveLength(2);
    }
  });

  it("has puffs over the wings only as seen from the seat", () => {
    expect(turn(true)).toContainEqual(particleKinds.wingVapour);
    expect(turn(false)).not.toContainEqual(particleKinds.wingVapour);
  });
});

describe("a tip's trail", () => {
  it("ends at the tip, but for its faint end", () => {
    const particles = new SeenParticles(64);
    const effects = new Effects(particles, noBlasts, noStrikes, {
      smokeEveryMeters: SMOKE_EVERY_METERS,
      hasWingVapour: () => true,
      hasTipVapour: () => false,
    });
    const own = createJet();

    own.loadFactor = 5;
    effects.advance(
      { own, foe: new ShownJet(), missiles: new Map() },
      1 / 60,
      false,
    );

    expect(particles.puffs).toHaveLength(2);
    for (const { kind, position } of particles.puffs) {
      // It flies to -z, and its tips are 6.1 m aft of its middle
      expect(position.z - kind.lengthMeters / 2).toBeCloseTo(6.1 - 1);
    }
  });
});

describe("aeronautic's trails of the tips", () => {
  const turn = (airframe?: Airframe): number => {
    const particles = new SeenParticles(64);
    const effects = new Effects(particles, noBlasts, noStrikes, {
      smokeEveryMeters: SMOKE_EVERY_METERS,
      hasWingVapour: () => true,
      hasTipVapour: () => true,
    });
    const own = createJet(airframe ? { airframe } : {});

    own.loadFactor = 5;
    effects.advance(
      { own, foe: new ShownJet(), missiles: new Map() },
      1 / 60,
      false,
    );

    return particles.puffs.filter(
      ({ kind }) => kind.lifeSeconds === particleKinds.tipVapour.lifeSeconds,
    ).length;
  };

  it("take the place of the particles", () => {
    expect(turn()).toBe(0);
  });

  it("leave particles to the tip that is left once a wing is gone", () => {
    expect(turn([0, 1, 1, 1, 1])).toBe(1);
  });
});
