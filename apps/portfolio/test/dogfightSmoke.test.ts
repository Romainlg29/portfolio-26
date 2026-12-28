import { Vector3, type Vector3Like } from "three";
import { describe, expect, it } from "vitest";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import { type Airframe, type Damage, NO_DAMAGE } from "@/dogfight/combat/parts";
import type { FightEvent } from "@/dogfight/net/messages";
import { Effects } from "@/dogfight/scene/Effects";
import { type ParticleKind, Particles } from "@/dogfight/scene/Particles";

const METERS_PER_SECOND = 200;
const SMOKE_EVERY_METERS = 8;

type Puff = { kind: ParticleKind; position: Vector3; velocity: Vector3 };

/** Keeps what is set off, as it was: the looks are written over for the next. */
class SeenParticles extends Particles {
  readonly puffs: Puff[] = [];

  override emit(
    kind: ParticleKind,
    position: Vector3Like,
    velocity: Vector3Like,
  ): void {
    this.puffs.push({
      kind: structuredClone(kind),
      position: new Vector3().copy(position),
      velocity: new Vector3().copy(velocity),
    });
  }
}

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

const fly = (hurt: Hurt, frames = 60): Puff[] => {
  const particles = new SeenParticles(8);
  const effects = new Effects(particles, {
    smokeEveryMeters: SMOKE_EVERY_METERS,
    hasWingVapour: true,
  });
  const own = createJet(hurt);
  const shown = { own, foe: new ShownJet(), missiles: new Map() };

  for (let frame = 0; frame < frames; frame += 1) {
    own.position.addScaledVector(own.velocity, 1 / 60);
    effects.advance(shown, 1 / 60, false);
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

const strike = (hit: Partial<Extract<FightEvent, { type: "hit" }>>): Puff[] => {
  const particles = new SeenParticles(8);
  const effects = new Effects(particles, {
    smokeEveryMeters: SMOKE_EVERY_METERS,
    hasWingVapour: true,
  });
  const own = createJet();

  own.position.set(100, 500, 0);
  // Turned to the left: what is ahead of it is at -x
  own.attitude.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  effects.show(
    { type: "hit", on: "one", weapon: "gun", damage: 5, ...hit },
    "one",
    { own, foe: new ShownJet(), missiles: new Map() },
  );

  return particles.puffs;
};

describe("a hit", () => {
  it("shows where it struck, as the jet lies in the air", () => {
    for (const { position } of strike({ place: [0, 0, -8] })) {
      expect(position.distanceTo(new Vector3(92, 500, 0))).toBeLessThan(1e-6);
    }
  });

  it("shows at the middle of the jet if nobody says where", () => {
    for (const { position } of strike({})) {
      expect(position.distanceTo(new Vector3(100, 500, 0))).toBeLessThan(1e-6);
    }
  });

  it("is over in a moment, and leaves dust only for the gun", () => {
    const byGun = strike({});

    expect(smokeOf(byGun).length).toBeGreaterThan(0);
    for (const { kind } of byGun) expect(kind.lifeSeconds).toBeLessThan(1);
    expect(smokeOf(strike({ weapon: "shortRange" }))).toHaveLength(0);
  });
});
