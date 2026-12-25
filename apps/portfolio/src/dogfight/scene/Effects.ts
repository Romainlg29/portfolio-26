import { type Quaternion, Vector3 } from "three";
import type { Combat } from "../combat/Combat";
import type { FightEvent } from "../net/messages";
import { particleKinds } from "./kinds";
import type { Particles } from "./Particles";

/** As the server's gun: `crates/combat/src/gun.rs`. */
const SECONDS_BETWEEN_ROUNDS = 1 / 28;
const MUZZLE_METERS_PER_SECOND = 1050;
const SPREAD = 0.0025;
/** Beside the cockpit, in the jet's own frame. */
const MUZZLE = new Vector3(0.95, 0.35, -4.2);
const BELLY = new Vector3(0, -0.4, 3);
const TAIL = new Vector3(0, 0.1, 7);

const FLARES_A_DECOY = 3;
/** Under this much health it trails smoke. */
const SMOKES_UNDER_HEALTH = 55;
const SECONDS_BETWEEN_DAMAGE_SMOKE = 0.05;
const HIT_SPARKS = 14;
const BLAST_SPARKS = 26;
const BLAST_BALLS = 9;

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

const eitherWay = (): number => Math.random() * 2 - 1;

/** A jet that shoots, burns or lets go of its decoys. */
type Shooter = {
  position: Vector3;
  attitude: Quaternion;
  velocity: Vector3;
};

/** Turns what happens in the fight into fire and smoke. */
export class Effects {
  protected readonly _particles: Particles;
  protected readonly _combat: Combat;
  protected readonly _smokeEveryMeters: number;
  /** Where each missile last left smoke */
  protected readonly _trails = new Map<number, Vector3>();
  protected readonly _untilRound = { own: 0, foe: 0 };
  protected readonly _untilVapour = { own: 0, foe: 0 };
  protected readonly _untilSmoke = { own: 0, foe: 0 };

  constructor(particles: Particles, combat: Combat, smokeEveryMeters: number) {
    this._particles = particles;
    this._combat = combat;
    this._smokeEveryMeters = smokeEveryMeters;
  }

  /** Listens to the fight. Returns how to stop. */
  connect(): () => void {
    return this._combat.onEvent((event) => this._show(event));
  }

  /** @hot */
  advance(seconds: number): void {
    const { view, own, foe, input } = this._combat;

    if (!view) return;

    const isLive = view.phase === "live";

    if (isLive && input.controls.isFiring && view.you.rounds > 0) {
      this._shoot("own", own, seconds);
    }
    if (view.foe) {
      if (view.foe.isFiring && isLive) this._shoot("foe", foe, seconds);
      this._smoulder("foe", foe, view.foe.health, seconds);
      this._wring("foe", foe, foe.loadFactor, seconds);
    }
    this._wring("own", own, own.loadFactor, seconds);
    this._smoulder("own", own, view.you.health, seconds);
    this._trail();
  }

  /** The end of a jet. */
  explode({ position, velocity }: Shooter): void {
    const { _particles: particles } = this;

    for (let i = 0; i < BLAST_BALLS; i += 1) {
      scatter(place.copy(position), 5);
      scatter(flight.copy(velocity).multiplyScalar(0.6), 25);
      particles.emit(particleKinds.fireball, place, flight);
      particles.emit(particleKinds.blackSmoke, place, flight);
    }
    this._spark(position, velocity, BLAST_SPARKS, 110);
  }

  /** @hot */
  protected _shoot(
    who: "own" | "foe",
    { position, attitude, velocity }: Shooter,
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
    { position, attitude, velocity }: Shooter,
    loadFactor: number,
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
    for (const tip of WING_TIPS) {
      place.copy(tip).applyQuaternion(attitude).add(position);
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
    { position, attitude, velocity }: Shooter,
    health: number,
    seconds: number,
  ): void {
    this._untilSmoke[who] -= seconds;
    if (health > SMOKES_UNDER_HEALTH || this._untilSmoke[who] > 0) return;

    this._untilSmoke[who] = SECONDS_BETWEEN_DAMAGE_SMOKE;
    place.copy(TAIL).applyQuaternion(attitude).add(position);
    flight.copy(velocity).multiplyScalar(0.25);
    this._particles.emit(particleKinds.damageSmoke, place, flight);
  }

  /** @hot */
  protected _trail(): void {
    const { missiles } = this._combat;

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

  protected _show(event: FightEvent): void {
    const { side, own, foe, view } = this._combat;

    switch (event.type) {
      case "decoyReleased":
        this._releaseFlares(event.by === side ? own : foe);
        break;
      case "hit": {
        const struck = event.on === side ? own : foe;

        if (struck === own || view?.foe) {
          this._spark(struck.position, struck.velocity, HIT_SPARKS, 60);
        }
        break;
      }
      case "missileEnded": {
        const last = this._trails.get(event.missile);

        if (last) this._burst(last);
        break;
      }
      case "launched":
        // Its trail tells
        break;
    }
  }

  protected _burst(position: Vector3): void {
    flight.set(0, 0, 0);
    this._particles.emit(particleKinds.fireball, position, flight);
    this._particles.emit(particleKinds.blackSmoke, position, flight);
  }

  protected _releaseFlares({ position, attitude, velocity }: Shooter): void {
    for (let i = 0; i < FLARES_A_DECOY; i += 1) {
      place.copy(BELLY).applyQuaternion(attitude).add(position);
      flight
        .set((i - 1) * 22 + eitherWay() * 5, -24, eitherWay() * 6)
        .applyQuaternion(attitude)
        .add(velocity);
      this._particles.emit(particleKinds.flare, place, flight);
      this._particles.emit(particleKinds.flareSmoke, place, flight);
    }
  }
}

/** Moves a point, or a speed, by up to so much each way. */
const scatter = (vector: Vector3, most: number): Vector3 => {
  vector.x += eitherWay() * most;
  vector.y += eitherWay() * most;
  vector.z += eitherWay() * most;

  return vector;
};
