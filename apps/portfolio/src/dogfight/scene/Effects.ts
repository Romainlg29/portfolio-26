import { Vector3 } from "three";
import type { ShownFight, ShownJet } from "../combat/ShownFight";
import { isLost, type Part, PARTS, wholenessOf } from "../combat/parts";
import type { Wreck } from "../combat/wreckOf";
import type { FightEvent, Side } from "../net/messages";
import type { Amounts } from "./amounts";
import { particleKinds } from "./kinds";
import type { ParticleKind, Particles } from "./Particles";

/** As the server's gun: `crates/combat/src/gun.rs`. */
const SECONDS_BETWEEN_ROUNDS = 1 / 28;
const MUZZLE_METERS_PER_SECOND = 1050;
const SPREAD = 0.0025;
/** Beside the cockpit, in the jet's own frame. */
const MUZZLE = new Vector3(0.95, 0.35, -4.2);
const TAIL = new Vector3(0, 0.1, 7);

/** Under this much health it trails smoke. */
const SMOKES_UNDER_HEALTH = 55;
/** Its puffs are smaller than those of a missile, and closer. */
const DAMAGE_SMOKE_SPACING = 0.5;
/** Under this much of it, a part smokes, or lets fuel out. */
const PART_SMOKES_UNDER = 0.6;
/** Where each part is torn, as `airframe.rs` has them, and what comes out. */
const TORN: Readonly<
  Record<Part, { place: Vector3; smoke: ParticleKind; isEngine?: true }>
> = {
  leftWing: {
    place: new Vector3(-3.1, 0, 4.4),
    smoke: particleKinds.fuelMist,
  },
  rightWing: {
    place: new Vector3(3.1, 0, 4.4),
    smoke: particleKinds.fuelMist,
  },
  leftEngine: {
    place: new Vector3(-0.75, 0.1, 6.4),
    smoke: particleKinds.damageSmoke,
    isEngine: true,
  },
  rightEngine: {
    place: new Vector3(0.75, 0.1, 6.4),
    smoke: particleKinds.damageSmoke,
    isEngine: true,
  },
  nose: {
    place: new Vector3(0, 0.1, -7),
    smoke: particleKinds.damageSmoke,
  },
};
const HIT_SPARKS = 14;
const CHAFF_PIECES = 16;
/** Of its speed, what is left of a jet has. The air slows it as `kinds` says. */
export const BLAST_PACE = 0.6;
const BLAST_SPARKS = 26;
const BLAST_BALLS = 20;
const BLAST_METERS_PER_SECOND = 20;

/** The model's `FX_Wingtip_…`, and over the wing's root. */
const WING_TIPS = [new Vector3(-6.8, -0.21, 6.1), new Vector3(6.8, -0.21, 6.1)];
const WING_ROOTS = [new Vector3(-2.6, 0.5, 2.6), new Vector3(2.6, 0.5, 2.6)];
/** A turn of so many g shows at the tips, and of so many over the wings. */
const TIPS_SHOW_AT_G = 4.5;
const WINGS_SHOW_AT_G = 6.2;
/** As far as a piece of a tip's trail is long, but for some to overlap. */
const VAPOUR_EVERY_METERS = 9;

const place = new Vector3();
const flight = new Vector3();
const thrown = new Vector3();

const eitherWay = (): number => Math.random() * 2 - 1;

type EffectsOptions = Pick<Amounts, "smokeEveryMeters" | "hasWingVapour">;

/** Turns what happens in the fight into fire and smoke. */
export class Effects {
  protected readonly _particles: Particles;
  protected readonly _smokeEveryMeters: number;
  /** Where each missile last left smoke */
  protected readonly _trails = new Map<number, Vector3>();
  protected readonly _untilRound = { own: 0, foe: 0 };
  protected readonly _untilVapour = { own: 0, foe: 0 };
  protected readonly _hasWingVapour: boolean;
  protected readonly _untilSmoke = { own: 0, foe: 0 };

  constructor(
    particles: Particles,
    { smokeEveryMeters, hasWingVapour }: EffectsOptions,
  ) {
    this._hasWingVapour = hasWingVapour;
    this._particles = particles;
    this._smokeEveryMeters = smokeEveryMeters;
  }

  /** All smoke is gone at once: what is shown next is another moment. */
  clear(): void {
    this._particles.vanish();
    this._trails.clear();
  }

  /**
   * @param isFromSeat Whether the visitor's jet is seen from its seat: right
   *   over the wings, `WingVapour` would fill the picture, so particles do
   * @hot
   */
  advance(
    { own, foe, missiles }: ShownFight,
    seconds: number,
    isFromSeat: boolean,
  ): void {
    if (own.isSeen) this._tend("own", own, seconds);
    if (own.isSeen && (isFromSeat || !this._hasWingVapour)) {
      this._wring("own", own, seconds);
    }
    if (foe.isSeen && !this._hasWingVapour) this._wring("foe", foe, seconds);
    if (foe.isSeen) this._tend("foe", foe, seconds);
    this._trail(missiles);
  }

  /** @hot */
  protected _tend(who: "own" | "foe", jet: ShownJet, seconds: number): void {
    if (jet.isFiring) this._shoot(who, jet, seconds);
    this._smoulder(who, jet, seconds);
  }

  /** The end of a jet. */
  explode({ position, velocity }: Wreck): void {
    const { _particles: particles } = this;

    for (let i = 0; i < BLAST_BALLS; i += 1) {
      scatter(place.copy(position), 4);
      scatter(
        flight.copy(velocity).multiplyScalar(BLAST_PACE),
        // Most stay at its heart
        BLAST_METERS_PER_SECOND * ((i + 1) / BLAST_BALLS) ** 2,
      );
      // What is set off last is drawn over the others: some burn in the smoke
      particles.emit(particleKinds.embers, place, flight);
      if (i % 2 === 0) {
        particles.emit(particleKinds.blackSmoke, place, flight);
      }
    }
    flight.copy(velocity).multiplyScalar(BLAST_PACE);
    particles.emit(particleKinds.fireball, position, flight);
    particles.emit(particleKinds.flash, position, flight);
    this._spark(position, velocity, BLAST_SPARKS, 110);
  }

  /** @hot */
  protected _shoot(
    who: "own" | "foe",
    { position, attitude, velocity }: ShownJet,
    seconds: number,
  ): void {
    this._untilRound[who] -= seconds;
    if (this._untilRound[who] > 0) return;

    this._untilRound[who] = Math.max(
      this._untilRound[who] + SECONDS_BETWEEN_ROUNDS,
      0,
    );
    place.copy(MUZZLE).applyQuaternion(attitude).add(position);
    this._particles.emit(particleKinds.muzzle, place, velocity);
    flight
      .set(eitherWay() * SPREAD, eitherWay() * SPREAD, -1)
      .normalize()
      .applyQuaternion(attitude)
      .multiplyScalar(MUZZLE_METERS_PER_SECOND)
      .add(velocity);
    this._particles.emit(particleKinds.tracer, place, flight);
  }

  /**
   * Leaves the vapour of a hard turn.
   * @hot
   */
  protected _wring(
    who: "own" | "foe",
    { position, attitude, velocity, loadFactor, airframe }: ShownJet,
    seconds: number,
  ): void {
    this._untilVapour[who] -= velocity.length() * seconds;
    if (loadFactor < TIPS_SHOW_AT_G || this._untilVapour[who] > 0) return;

    this._untilVapour[who] = Math.max(
      this._untilVapour[who] + VAPOUR_EVERY_METERS,
      0,
    );
    // Nearly at rest, and still along the way that it came
    flight.copy(velocity).multiplyScalar(0.02);
    for (let index = 0; index < WING_TIPS.length; index += 1) {
      // No tip, no trail: the wings come first of all parts
      if (isLost(airframe, PARTS[index]!)) continue;

      place.copy(WING_TIPS[index]!).applyQuaternion(attitude).add(position);
      this._particles.emit(particleKinds.tipVapour, place, flight);
    }
    if (loadFactor < WINGS_SHOW_AT_G) return;

    flight.copy(velocity).multiplyScalar(0.94);
    for (const root of WING_ROOTS) {
      place.copy(root).applyQuaternion(attitude).add(position);
      this._particles.emit(particleKinds.wingVapour, place, flight);
    }
  }

  /** @hot */
  protected _smoulder(
    who: "own" | "foe",
    jet: ShownJet,
    seconds: number,
  ): void {
    const every = this._smokeEveryMeters * DAMAGE_SMOKE_SPACING;
    const speed = jet.velocity.length();
    let until = this._untilSmoke[who] - speed * seconds;

    // As many as its way since the last frame has room for
    for (; until <= 0; until += every) {
      this._puff(jet, speed > 0 ? until / speed : 0);
    }
    this._untilSmoke[who] = until;
  }

  /**
   * Lets one puff out of each torn part.
   * @param since When, in seconds from now: none, or less
   * @hot
   */
  protected _puff(jet: ShownJet, since: number): void {
    const { health, airframe, velocity } = jet;
    let isTorn = false;

    for (const part of PARTS) {
      if (wholenessOf(airframe, part) >= PART_SMOKES_UNDER) continue;

      const { place: tear, smoke, isEngine } = TORN[part];

      isTorn = true;
      this._leak(jet, tear, smoke, since);
      if (isEngine === true && isLost(airframe, part)) {
        // The fire stays with the jet, where the smoke is left behind
        place.addScaledVector(velocity, -since);
        this._particles.emit(particleKinds.engineFire, place, velocity);
      }
    }
    if (!isTorn && health <= SMOKES_UNDER_HEALTH) {
      this._leak(jet, TAIL, particleKinds.damageSmoke, since);
    }
  }

  /**
   * Lets smoke out of a place on a jet.
   * @hot
   */
  protected _leak(
    { position, attitude, velocity }: ShownJet,
    tear: Vector3,
    smoke: ParticleKind,
    since: number,
  ): void {
    place
      .copy(tear)
      .applyQuaternion(attitude)
      .add(position)
      .addScaledVector(velocity, since);
    flight.copy(velocity).multiplyScalar(0.25);
    this._particles.emit(smoke, place, flight);
  }

  /** @hot */
  protected _trail(missiles: ShownFight["missiles"]): void {
    for (const id of this._trails.keys()) {
      if (!missiles.has(id)) this._trails.delete(id);
    }
    for (const id of missiles.keys()) {
      const { follower, isBurning } = missiles.get(id)!;
      const last = this._trails.get(id) ?? follower.position.clone();
      const meters = last.distanceTo(follower.position);
      const count = Math.min(Math.floor(meters / this._smokeEveryMeters), 24);

      this._trails.set(id, last);
      if (!isBurning) {
        // Its smoke begins, and ends, where its motor does
        last.copy(follower.position);
        continue;
      }
      flight.copy(follower.velocity).multiplyScalar(0.02);
      for (let i = 1; i <= count; i += 1) {
        place.lerpVectors(last, follower.position, i / count);
        this._particles.emit(particleKinds.smoke, place, flight);
      }
      if (count > 0) last.copy(follower.position);
      this._particles.emit(
        particleKinds.rocket,
        follower.position,
        follower.velocity,
      );
    }
  }

  protected _spark(
    position: Vector3,
    velocity: Vector3,
    count: number,
    speed: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      this._particles.emit(
        particleKinds.spark,
        position,
        scatter(flight.copy(velocity), speed),
      );
    }
  }

  /**
   * Shows what happened.
   * @param side The visitor's
   */
  show(event: FightEvent, side: Side, { own, foe }: ShownFight): void {
    switch (event.type) {
      case "hit": {
        const struck = event.on === side ? own : foe;

        if (struck.isSeen) {
          place.copy(struck.position);
          if (event.part) {
            thrown
              .copy(TORN[event.part].place)
              .applyQuaternion(struck.attitude);
            place.add(thrown);
          }
          this._spark(place, struck.velocity, HIT_SPARKS, 60);
        }
        break;
      }
      case "missileEnded": {
        const last = this._trails.get(event.missile);

        if (last) this._burst(last);
        break;
      }
      case "targetDowned":
        // Where it was last shown, if it ever was
        if (foe.position.lengthSq() > 0) this.explode(foe);
        break;
      case "chaffReleased":
        this._glitter(event.by === side ? own : foe);
        break;
      case "launched":
      case "decoyReleased":
        // Its trail tells, and `Flares` shows them
        break;
    }
  }

  /** Lets a little cloud of chaff out under the tail. */
  protected _glitter({ isSeen, position, attitude, velocity }: ShownJet): void {
    if (!isSeen) return;

    place.copy(TAIL).applyQuaternion(attitude).add(position);
    for (let i = 0; i < CHAFF_PIECES; i += 1) {
      scatter(flight.copy(velocity).multiplyScalar(0.25), 9);
      this._particles.emit(particleKinds.chaff, place, flight);
    }
  }

  protected _burst(position: Vector3): void {
    flight.set(0, 0, 0);
    this._particles.emit(particleKinds.fireball, position, flight);
    this._particles.emit(particleKinds.blackSmoke, position, flight);
  }
}

/** Moves a point, or a speed, by up to so much each way. */
const scatter = (vector: Vector3, most: number): Vector3 => {
  vector.x += eitherWay() * most;
  vector.y += eitherWay() * most;
  vector.z += eitherWay() * most;

  return vector;
};
