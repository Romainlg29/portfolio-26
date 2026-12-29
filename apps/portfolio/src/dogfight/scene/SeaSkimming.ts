import { Group, Vector3 } from "three";
import { SEATS, type Who } from "../combat/seats";
import { jetOf, type ShownFight, type ShownJet } from "../combat/ShownFight";
import type { GroundHeight } from "../combat/wreckOf";
import type { Amounts } from "./amounts";
import { particleKinds } from "./kinds";
import type { Particles } from "./Particles";
import { mistOf, type Skim, skimmingOf, SKIMS_UNDER_METERS } from "./skimming";
import { Wake, type WakePoint } from "./Wake";

/** The wash of a jet meets the water behind it, further back from higher up. */
const BEHIND_METERS = 9;
const BEHIND_FOR_HEIGHT = 0.8;
/** A piece of the wake is so long: short enough for a turn. */
const PIECE_METERS = 12;
/** Further than this from one frame to the next it is another flight. */
const JUMP_METERS = 300;

/** Where a fan leaves the water, to each side of the way. */
const FAN_ASIDE_METERS = 3.5;
/** How fast it goes out and up, at the strongest, and after the jet. */
const FAN_OUT_SPEED = 17;
const FAN_UP_SPEED = 15;
const FAN_AFTER_SHARE = 0.16;
/** Of its speed, what chance makes of each puff. */
const FAN_CHANCE = 0.6;
/** Metres it may leave the water nearer or further. */
const FAN_WIDTH_METERS = 1.8;
/** How many of them are streaks. */
const STREAK_SHARE = 0.45;
const FAN_OVER_WATER_METERS = 0.4;
/** Weaker than this there is a wake, and no spray. */
const SPRAYS_FROM = 0.12;
/** However long a frame was. */
const MOST_PUFFS = 16;

/** Mist appears so far ahead of the canopy, and goes by it on all sides. */
const MIST_AHEAD_METERS = 70;
const MIST_CLOSEST_METERS = 2.2;
const MIST_FURTHEST_METERS = 7;
/** The strongest it gets, in shreds a second. */
const MIST_A_SECOND = 90;
const MIST_AFTER_SHARE = 0.01;
const CANOPY_METERS = 1;

const forward = new Vector3();
const place = new Vector3();
const flight = new Vector3();

const eitherWay = (): number => Math.random() * 2 - 1;

const createPoint = (): WakePoint => ({
  x: 0,
  z: 0,
  rightX: 1,
  rightZ: 0,
  alongMeters: 0,
  bornSeconds: 0,
  strength: 0,
});

/** What one jet leaves on the water. */
class Track {
  readonly skim: Skim = {
    heightMeters: 0,
    speedMetersPerSecond: 0,
    throttle: 0,
  };
  /** Where its wash meets the water now */
  readonly foot = new Vector3();
  /** To the right of its way there, one long */
  readonly right = new Vector3();
  /** The last place of its wake, and room for the one after it */
  last = createPoint();
  next = createPoint();
  isOn = false;
  untilSprayMeters = 0;
}

/**
 * What a jet stirs up that flies low over the sea: a wake of foam behind it,
 * two fans of spray, and mist past the canopy.
 */
export class SeaSkimming extends Group {
  /** Whether there is more than the wake: the spray, and the mist */
  hasSpray = true;
  protected readonly _particles: Particles;
  protected readonly _groundHeight: GroundHeight;
  protected readonly _sprayEveryMeters: number;
  protected readonly _wake: Wake;
  protected readonly _tracks = Object.fromEntries(
    SEATS.map((who) => [who, new Track()]),
  ) as Record<Who, Track>;
  protected _untilMist = 0;

  /** @param groundHeight Metres over the sea, at x and z: 0 on the sea */
  constructor(
    particles: Particles,
    groundHeight: GroundHeight,
    { wakePieces, sprayEveryMeters }: Amounts["skimming"],
  ) {
    super();
    this._particles = particles;
    this._groundHeight = groundHeight;
    this._sprayEveryMeters = sprayEveryMeters;
    this._wake = new Wake(wakePieces);
    this.add(this._wake);
  }

  /** The sea forgets: what is shown next is another moment. */
  forget(): void {
    this._wake.vanish();
    for (const who of SEATS) this._tracks[who].isOn = false;
  }

  /**
   * @param isFromSeat Whether the visitor sees it from under their own canopy
   * @hot
   */
  follow(fight: ShownFight, seconds: number, isFromSeat: boolean): void {
    const { own } = fight;

    this._wake.follow(own.position, seconds);
    if (seconds <= 0) return;

    for (const who of SEATS) {
      this._stir(this._tracks[who], jetOf(fight, who), seconds);
    }
    if (isFromSeat && this._tracks.own.isOn) this._pass(own, seconds);
  }

  /** Frees the graphics card of it. */
  override dispose(): void {
    this._wake.dispose();
  }

  /** @hot */
  protected _stir(track: Track, jet: ShownJet, seconds: number): void {
    const strength = this._read(track, jet);

    if (strength <= 0) {
      track.isOn = false;

      return;
    }
    this._lay(track, strength);
    if (this.hasSpray && strength > SPRAYS_FROM) {
      this._spray(track, jet.velocity, strength, seconds);
    }
  }

  /**
   * Finds where a jet's wash meets the water, and how hard.
   * @returns How hard, 0 for not at all
   * @hot
   */
  protected _read({ skim, foot, right }: Track, jet: ShownJet): number {
    const { position, velocity } = jet;

    if (!jet.isSeen || position.y > SKIMS_UNDER_METERS) return 0;

    forward.set(velocity.x, 0, velocity.z);
    skim.heightMeters = position.y;
    skim.speedMetersPerSecond = forward.length();
    skim.throttle = jet.throttle;

    const strength = skimmingOf(skim);

    if (strength <= 0) return 0;

    forward.normalize();
    right.set(-forward.z, 0, forward.x);
    foot
      .copy(position)
      .addScaledVector(
        forward,
        -BEHIND_METERS - position.y * BEHIND_FOR_HEIGHT,
      );

    return this._groundHeight(foot.x, foot.z) > 0 ? 0 : strength;
  }

  /** @hot */
  protected _lay(track: Track, strength: number): void {
    const { last, next, foot, right } = track;
    const meters = Math.sqrt((foot.x - last.x) ** 2 + (foot.z - last.z) ** 2);
    const isNew = !track.isOn || meters > JUMP_METERS;

    if (!isNew && meters < PIECE_METERS) return;

    next.x = foot.x;
    next.z = foot.z;
    next.rightX = right.x;
    next.rightZ = right.z;
    next.bornSeconds = this._wake.nowSeconds;
    // It comes up out of nothing, and does not begin with an edge
    next.strength = isNew ? 0 : strength;
    next.alongMeters = isNew ? 0 : last.alongMeters + meters;
    if (!isNew) this._wake.lay(last, next);
    track.isOn = true;
    track.last = next;
    track.next = last;
  }

  /** @hot */
  protected _spray(
    track: Track,
    velocity: Vector3,
    strength: number,
    seconds: number,
  ): void {
    const { foot, right, skim } = track;
    const every = this._sprayEveryMeters;
    const speed = skim.speedMetersPerSecond;
    let until = Math.max(
      track.untilSprayMeters - speed * seconds,
      -every * MOST_PUFFS,
    );

    // As many as its way since the last frame has room for
    for (; until <= 0; until += every) {
      for (let side = -1; side <= 1; side += 2) {
        const chance = 1 + eitherWay() * FAN_CHANCE;

        place
          .copy(foot)
          .addScaledVector(velocity, (until - Math.random() * every) / speed)
          .addScaledVector(
            right,
            side * FAN_ASIDE_METERS + eitherWay() * FAN_WIDTH_METERS,
          );
        place.y = FAN_OVER_WATER_METERS;
        flight
          .copy(velocity)
          .multiplyScalar(FAN_AFTER_SHARE)
          .addScaledVector(right, side * FAN_OUT_SPEED * strength * chance);
        flight.y = FAN_UP_SPEED * strength * (1 + eitherWay() * FAN_CHANCE);
        this._particles.emit(
          Math.random() < STREAK_SHARE
            ? particleKinds.sprayStreak
            : particleKinds.spray,
          place,
          flight,
        );
      }
    }
    track.untilSprayMeters = until;
  }

  /**
   * Has shreds of mist go by the canopy.
   * @hot
   */
  protected _pass({ position, velocity }: ShownJet, seconds: number): void {
    if (!this.hasSpray) return;

    this._untilMist -= mistOf(this._tracks.own.skim) * MIST_A_SECOND * seconds;
    if (this._untilMist > 0) return;

    this._untilMist = Math.random() * 2;

    const angle = Math.random() * Math.PI * 2;
    const meters =
      MIST_CLOSEST_METERS +
      Math.random() * (MIST_FURTHEST_METERS - MIST_CLOSEST_METERS);

    place
      .copy(position)
      .addScaledVector(forward.copy(velocity).normalize(), MIST_AHEAD_METERS)
      .addScaledVector(this._tracks.own.right, Math.cos(angle) * meters);
    place.y += CANOPY_METERS + Math.sin(angle) * meters;
    // It hangs in the air, drawn out along the way
    flight.copy(velocity).multiplyScalar(MIST_AFTER_SHARE);
    if (place.y > 0) {
      this._particles.emit(particleKinds.seaMist, place, flight);
    }
  }
}
