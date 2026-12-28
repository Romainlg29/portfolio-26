import { Vector3 } from "three";
import type { ShownFight, ShownJet } from "../combat/ShownFight";
import { isLost, PARTS } from "../combat/parts";
import type { Wreck } from "../combat/wreckOf";
import type { FightEvent, Side } from "../net/messages";
import { isInVr } from "../vr/useVr";
import type { Amounts } from "./amounts";
import { damageLooks, particleKinds } from "./kinds";
import {
  createMixedKind,
  type Look,
  mixLook,
  type Outlet,
  OUTLETS,
  TRAILS,
} from "./outlets";
import type { Particles } from "./Particles";

/** As the server's gun: `crates/combat/src/gun.rs`. */
const SECONDS_BETWEEN_ROUNDS = 1 / 28;
const MUZZLE_METERS_PER_SECOND = 1050;
const SPREAD = 0.0025;
/** Beside the cockpit, in the jet's own frame. */
const MUZZLE = new Vector3(0.95, 0.35, -4.2);

/** What a damaged jet leaves is closer together than a missile's smoke. */
const DAMAGE_SMOKE_SPACING = 0.4;
/** Of that, how much more or less from one puff to the next, and of its size. */
const SPACING_VARIES = 0.4;
const SIZE_VARIES = 0.35;
/** Of the jet's speed, what a flame keeps, and what a puff begins with. */
const FLAME_PACE = 0.86;
const TRAIL_PACE = 0.65;
/** A flame turns to smoke so far behind the place that burns. */
const SMOKES_AFTER_METERS = 2;
/** The torn air behind a jet throws smoke each way. */
const TRAIL_METERS_PER_SECOND = 3.5;

const HIT_SPARKS = 14;
const HIT_DEBRIS = 3;
const HIT_DEBRIS_PACE = 0.8;
const HIT_DEBRIS_METERS_PER_SECOND = 9;
const CHAFF_PIECES = 16;
/** Where it comes out, in the jet's own frame. */
const TAIL = new Vector3(0, 0.1, 7);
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
const mixed = createMixedKind();

const eitherWay = (): number => Math.random() * 2 - 1;

type Hit = Extract<FightEvent, { type: "hit" }>;

type EffectsOptions = Pick<Amounts, "smokeEveryMeters" | "hasWingVapour">;

/** Turns what happens in the fight into fire and smoke. */
export class Effects {
  protected readonly _particles: Particles;
  protected readonly _smokeEveryMeters: number;
  /** Where each missile was last, or in a headset last left smoke */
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
    while (until <= 0) {
      this._puff(jet, speed > 0 ? until / speed : 0);
      until += every * (1 + eitherWay() * SPACING_VARIES);
    }
    this._untilSmoke[who] = until;
  }

  /**
   * Lets one puff out of each place that burns, smokes or leaks.
   * @param since When, in seconds from now: none, or less
   * @hot
   */
  protected _puff(jet: ShownJet, since: number): void {
    for (const outlet of OUTLETS) {
      const strength = outlet.strengthOf(jet);

      if (strength <= 0) continue;

      const { substance } = outlet;
      const isFire = substance === "fire";

      this._startFrom(jet, outlet, isFire ? SMOKES_AFTER_METERS : 0);
      this._release(TRAILS[substance], strength, since, TRAIL_PACE);
      if (!isFire) continue;

      // Set off after its smoke, it is drawn over it
      this._startFrom(jet, outlet, 0);
      this._release(damageLooks.flame, strength, since, FLAME_PACE);
    }
  }

  /**
   * Has the next puff begin at a place on a jet, or behind it, at its speed.
   * @hot
   */
  protected _startFrom(
    { position, attitude, velocity }: ShownJet,
    outlet: Outlet,
    metersBehind: number,
  ): void {
    place.copy(outlet.place);
    place.z += metersBehind;
    place.applyQuaternion(attitude).add(position);
    flight.copy(velocity);
  }

  /**
   * @param pace Of the jet's speed, what it keeps
   * @hot
   */
  protected _release(
    look: Look,
    strength: number,
    since: number,
    pace: number,
  ): void {
    // It flew on by itself since then: without that, each frame leaves a gap
    place.addScaledVector(flight, since * (1 - pace));
    scatter(flight.multiplyScalar(pace), TRAIL_METERS_PER_SECOND * strength);
    this._particles.emit(
      mixLook(mixed, look, strength, 1 + eitherWay() * SIZE_VARIES),
      place,
      flight,
    );
  }

  /**
   * `MissileTrails` has their smoke, but not in a headset: there it is these puffs.
   * @hot
   */
  protected _trail(missiles: ShownFight["missiles"]): void {
    const hasPuffs = isInVr();

    for (const id of this._trails.keys()) {
      if (!missiles.has(id)) this._trails.delete(id);
    }
    for (const id of missiles.keys()) {
      const { follower, isBurning } = missiles.get(id)!;
      const last = this._trails.get(id) ?? follower.position.clone();
      const meters = last.distanceTo(follower.position);
      const count = Math.min(Math.floor(meters / this._smokeEveryMeters), 24);

      this._trails.set(id, last);
      if (!isBurning || !hasPuffs) {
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

        if (struck.isSeen) this._strike(struck, event);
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

  /** Where a round or a missile struck: at its middle if nobody says. */
  protected _strike(
    { position, attitude, velocity }: ShownJet,
    { place: struckAt, weapon }: Pick<Hit, "place" | "weapon">,
  ): void {
    place.set(0, 0, 0);
    if (struckAt) place.fromArray(struckAt);
    place.applyQuaternion(attitude).add(position);
    this._spark(place, velocity, HIT_SPARKS, 60);
    // A missile's own blast hides the rest
    if (weapon !== "gun") return;

    for (let i = 0; i < HIT_DEBRIS; i += 1) {
      flight.copy(velocity).multiplyScalar(HIT_DEBRIS_PACE);
      scatter(flight, HIT_DEBRIS_METERS_PER_SECOND);
      this._particles.emit(particleKinds.debris, place, flight);
    }
    this._particles.emit(particleKinds.impact, place, velocity);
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
