import { Vector3 } from "three";
import type { Falling } from "../combat/Falling";
import type { Wreckage } from "../combat/Wreckage";
import type { Explosive } from "./Effects";
import { damageLooks, particleKinds } from "./kinds";
import { createMixedKind, type Look, mixLook } from "./outlets";
import type { Particles } from "./Particles";
import { eitherWay, scatter } from "./scatter";

/** Of the way between two puffs of a missile's smoke. */
const SPACING = 0.4;
/** Of that, how much more or less from one to the next, and of its size. */
const SPACING_VARIES = 0.4;
const SIZE_VARIES = 0.35;
/** For a wreck that lies still, or falls slowly: as if it went so fast. */
const SLOWEST_METERS_PER_SECOND = 30;

/** A wreck burns larger than a jet that still flies, and all over. */
const FLAMES = { size: 1.9, life: 1.9, pace: 0.86, spreadMeters: 1.6 };
const SMOKE = { size: 1.5, life: 1, pace: 0.65, spreadMeters: 0.6 };
const TRAIL_METERS_PER_SECOND = 3.5;

/** The smoke of what lies there leans with the wind, as it rises. */
const RISES = new Vector3(2.6, 8, 1.2);
const PYRE_METERS = 3;

/** Against the blast of a whole jet. */
const CRASH_BLAST = 1.25;
const EARTH_CLODS = 18;
const SPARKS = 16;
const SPARKS_METERS_PER_SECOND = 45;
/** How the sea is thrown up, by the body of a jet and by a lesser piece. */
const BODY_SPLASH = { drops: 34, metersPerSecond: 38 };
const SPLASHES_FROM_METERS = 4;
const PIECE_SPLASH = { drops: 10, metersPerSecond: 17 };

const place = new Vector3();
const flight = new Vector3();
const mixed = createMixedKind();

/** The fire and smoke of what is left of the jets, down to where it lies. */
export class WreckFire {
  protected readonly _particles: Particles;
  protected readonly _blasts: Pick<Explosive, "explode">;
  protected readonly _everyMeters: number;
  /** How far each piece goes until its next puff */
  protected readonly _untilPuff = new Map<Falling, number>();

  constructor(
    particles: Particles,
    blasts: Pick<Explosive, "explode">,
    smokeEveryMeters: number,
  ) {
    this._particles = particles;
    this._blasts = blasts;
    this._everyMeters = smokeEveryMeters * SPACING;
  }

  /** @hot */
  burn({ pieces }: Wreckage, seconds: number): void {
    for (const { falling } of pieces) {
      if (falling.fire > 0) this._smoke(falling, seconds);
    }
  }

  /** A piece comes down: the sea closes over it, the land does not. */
  land({ name, position, isLying }: Falling): void {
    const isBody = name === "body";

    if (!isLying) {
      this._splash(position, isBody ? BODY_SPLASH : PIECE_SPLASH);

      return;
    }

    for (let i = 0; i < SPARKS; i += 1) {
      scatter(flight.set(0, 0, 0), SPARKS_METERS_PER_SECOND);
      this._particles.emit(particleKinds.spark, position, flight);
    }
    for (let i = 0; i < EARTH_CLODS; i += 1) {
      scatter(flight.set(0, 14, 0), 13);
      this._particles.emit(particleKinds.debris, position, flight);
    }
    if (isBody) {
      this._blasts.explode(position, flight.set(0, 0, 0), CRASH_BLAST);
    }
  }

  /** @hot */
  protected _smoke(falling: Falling, seconds: number): void {
    const speed = Math.max(
      falling.velocity.length(),
      SLOWEST_METERS_PER_SECOND,
    );
    let until = (this._untilPuff.get(falling) ?? 0) - speed * seconds;

    // As many as its way since the last frame has room for
    while (until <= 0) {
      if (falling.isLying) this._rise(falling);
      else {
        this._trail(falling, damageLooks.soot, SMOKE, until / speed);
        // Set off after its smoke, it is drawn over it
        this._trail(falling, damageLooks.flame, FLAMES, until / speed);
      }
      until += this._everyMeters * (1 + eitherWay() * SPACING_VARIES);
    }
    this._untilPuff.set(falling, until);
  }

  /**
   * @param since When, in seconds from now: none, or less
   * @hot
   */
  protected _trail(
    { position, velocity, fire }: Falling,
    look: Look,
    { size, life, pace, spreadMeters }: typeof FLAMES,
    since: number,
  ): void {
    // It flew on by itself since then: without that, each frame leaves a gap
    place.copy(position).addScaledVector(velocity, since * (1 - pace));
    scatter(place, spreadMeters * fire);
    mixLook(mixed, look, fire, size * (1 + eitherWay() * SIZE_VARIES));
    mixed.lifeSeconds *= life;
    scatter(
      flight.copy(velocity).multiplyScalar(pace),
      TRAIL_METERS_PER_SECOND,
    );
    this._particles.emit(mixed, place, flight);
  }

  /** @hot */
  protected _rise({ position, fire }: Falling): void {
    scatter(place.copy(position), PYRE_METERS * fire);
    scatter(flight.copy(RISES), 1.4);
    this._particles.emit(particleKinds.pyreSmoke, place, flight);
    scatter(place.copy(position), PYRE_METERS * fire);
    scatter(flight.copy(RISES).multiplyScalar(0.7), 1);
    this._particles.emit(particleKinds.pyre, place, flight);
  }

  protected _splash(
    position: Vector3,
    { drops, metersPerSecond }: typeof BODY_SPLASH,
  ): void {
    // Its puffs are round, and the sea would cut them off along a line
    place.copy(position).setY(position.y + SPLASHES_FROM_METERS);
    for (let i = 0; i < drops; i += 1) {
      // The middle of it goes up highest
      const share = (i + 1) / drops;

      flight.set(0, metersPerSecond * share, 0);
      scatter(flight, metersPerSecond * (1.1 - share) * 0.5);
      flight.y = Math.abs(flight.y);
      this._particles.emit(particleKinds.splash, place, flight);
      this._particles.emit(particleKinds.sprayStreak, position, flight);
    }
  }
}
