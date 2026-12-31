import { Vector3 } from "three";
import { OTHERS, SEATS, type Who } from "../combat/seats";
import { jetOf, type ShownFight, type ShownJet } from "../combat/ShownFight";
import { isLost, PARTS } from "../combat/parts";
import type { Wreck } from "../combat/wreckOf";
import type { FightEvent, Side } from "../net/messages";
import { drawsSmoke } from "../vr/wornDetail";
import type { Amounts } from "./amounts";
import type { Blasts } from "./Blasts";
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
import { eitherWay, scatter } from "./scatter";
import type { Strikes } from "./Strikes";

/** As the server's gun: `crates/combat/src/gun.rs`. For a jet that is drawn simply. */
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
const CHAFF_PIECES = 16;
/** Where it comes out, in the jet's own frame. */
const TAIL = new Vector3(0, 0.1, 7);
/** As many as `Flares` lets go at once. */
const FAR_FLARES = 8;
/** Of the jet's speed, what they keep as they leave it. */
const FAR_FLARE_PACE = 0.55;
const FAR_FLARE_FALLS = 18;
const FAR_FLARE_METERS_PER_SECOND = 22;
const BLAST_SPARKS = 26;

/** Against the blast of a whole jet. */
const MISSILE_BLAST = 0.45;

/** The model's `FX_Wingtip_…`, and over the wing's root. */
const WING_TIPS = [new Vector3(-6.8, -0.21, 6.1), new Vector3(6.8, -0.21, 6.1)];
const WING_ROOTS = [new Vector3(-2.6, 0.5, 2.6), new Vector3(2.6, 0.5, 2.6)];
/** A turn of so many g shows at the tips, and of so many over the wings. */
const TIPS_SHOW_AT_G = 4.5;
const WINGS_SHOW_AT_G = 6.2;
/** From one puff over the wings to the next. */
const VAPOUR_EVERY_METERS = 9;
/** A tip's trail gets a piece at each frame, unless the jet has hardly moved. */
const TIP_EVERY_METERS = 2;
/** Against the way that it covers, for each piece to overlap the next. */
const TIP_OVERLAPS = 4 / 3;
/** A longer one would be straight across a turn. */
const LONGEST_TIP_PIECE_METERS = 24;
/** Its end is faint: that much may stand ahead of the tip. */
const TIP_LEADS_METERS = 1;
/** Of a jet that is drawn simply. */
const VAPOUR_SEEN_METERS = 2500;

const place = new Vector3();
const flight = new Vector3();
const mixed = createMixedKind();
const piece = { ...particleKinds.tipVapour, lengthMeters: 0 };

const createZeros = (): Record<Who, number> =>
  Object.fromEntries(SEATS.map((who) => [who, 0])) as Record<Who, number>;

type Hit = Extract<FightEvent, { type: "hit" }>;

/** What draws the blasts. */
export type Explosive = Pick<Blasts, "explode" | "explodeJet" | "clear">;

/** What draws the rounds that strike. */
export type Struck = Pick<Strikes, "strike" | "clear">;

type EffectsOptions = Pick<Amounts, "smokeEveryMeters"> & {
  /** Whether `WingVapour` is drawn now: from the seat, particles stand in for it */
  hasWingVapour: () => boolean;
  /** Whether aeronautic draws the trails of the tips of jets drawn in full */
  hasTipVapour: () => boolean;
};

/** Turns what happens in the fight into fire and smoke. */
export class Effects {
  protected readonly _particles: Particles;
  protected readonly _blasts: Explosive;
  protected readonly _strikes: Struck;
  protected readonly _smokeEveryMeters: number;
  /** Where each missile was last, or in a headset last left smoke */
  protected readonly _trails = new Map<number, Vector3>();
  protected readonly _untilRound = createZeros();
  protected readonly _untilVapour = createZeros();
  /** How far each has flown since its tips last left a piece of trail */
  protected readonly _sinceTip = createZeros();
  protected readonly _hasWingVapour: () => boolean;
  protected readonly _hasTipVapour: () => boolean;
  protected readonly _untilSmoke = createZeros();
  /** The other jet that is drawn in full, as of this frame */
  protected _inFull: Who = "foe";

  constructor(
    particles: Particles,
    blasts: Explosive,
    strikes: Struck,
    { smokeEveryMeters, hasWingVapour, hasTipVapour }: EffectsOptions,
  ) {
    this._hasWingVapour = hasWingVapour;
    this._hasTipVapour = hasTipVapour;
    this._particles = particles;
    this._blasts = blasts;
    this._strikes = strikes;
    this._smokeEveryMeters = smokeEveryMeters;
  }

  /** All smoke is gone at once: what is shown next is another moment. */
  clear(): void {
    this._particles.vanish();
    this._blasts.clear();
    this._strikes.clear();
    this._trails.clear();
  }

  /**
   * @param isFromSeat Whether the visitor's jet is seen from its seat: right
   *   over the wings, `WingVapour` would fill the picture, so particles do.
   *   From outside, a jet that is drawn in full keeps the trails of its tips,
   *   and has no puffs over its wings, which would be balls of cotton up close
   * @param inFull The other jet that is drawn in full, with `WingVapour`, a
   *   `JetGun` and its `JetDamage`, as the visitor's own
   * @hot
   */
  advance(
    fight: ShownFight,
    seconds: number,
    isFromSeat: boolean,
    inFull: Who = "foe",
  ): void {
    const { own, missiles } = fight;

    this._inFull = inFull;

    if (own.isSeen) this._smoulder("own", own, seconds, drawsSmoke());
    if (own.isSeen) this._wring("own", own, seconds, isFromSeat);
    for (const who of OTHERS) {
      const jet = jetOf(fight, who);

      if (!jet.isSeen) continue;
      const isInFull = who === inFull;

      if (isInFull || this._isNear(jet, own)) {
        const hasPuffs = isInFull ? isFromSeat && !this._hasWingVapour() : true;

        this._wring(who, jet, seconds, hasPuffs);
      }
      if (jet.isFiring && who !== inFull) this._shoot(who, jet, seconds);
      this._smoulder(who, jet, seconds, who === inFull && drawsSmoke());
    }
    this._trail(missiles);
  }

  /**
   * Whether another jet that is drawn simply is near enough for its vapour to be
   * seen.
   * @hot
   */
  protected _isNear(jet: ShownJet, own: ShownJet): boolean {
    return jet.position.distanceTo(own.position) < VAPOUR_SEEN_METERS;
  }

  /** The end of a jet. */
  explode(
    { position, velocity }: Wreck,
    { attitude }: Pick<ShownJet, "attitude">,
  ): void {
    this._blasts.explodeJet({ position, velocity, attitude });
    this._spark(position, velocity, BLAST_SPARKS, 110);
  }

  /** @hot */
  protected _shoot(
    who: Who,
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
   * @param hasPuffs Whether there is some over the wings too
   * @hot
   */
  protected _wring(
    who: Who,
    jet: ShownJet,
    seconds: number,
    hasPuffs: boolean,
  ): void {
    const meters = jet.velocity.length() * seconds;

    // aeronautic's are those of both wings: with one gone, particles are left
    const isDrawn =
      (who === "own" || who === this._inFull) &&
      this._hasTipVapour() &&
      !isLost(jet.airframe, "leftWing") &&
      !isLost(jet.airframe, "rightWing");

    if (!isDrawn) this._trailTips(who, jet, meters);
    this._untilVapour[who] -= meters;
    if (jet.loadFactor < WINGS_SHOW_AT_G || this._untilVapour[who] > 0) return;

    this._untilVapour[who] = Math.max(
      this._untilVapour[who] + VAPOUR_EVERY_METERS,
      0,
    );
    if (!hasPuffs) return;

    flight.copy(jet.velocity).multiplyScalar(0.94);
    for (const root of WING_ROOTS) {
      place.copy(root).applyQuaternion(jet.attitude).add(jet.position);
      this._particles.emit(particleKinds.wingVapour, place, flight);
    }
  }

  /**
   * Draws the trails of the tips on from where they got to: each piece of them
   * ends at its tip, as a particle is centred on where it is let go.
   * @param meters How far the jet came in this frame
   * @hot
   */
  protected _trailTips(
    who: Who,
    { position, attitude, velocity, loadFactor, airframe }: ShownJet,
    meters: number,
  ): void {
    if (loadFactor < TIPS_SHOW_AT_G) {
      this._sinceTip[who] = 0;

      return;
    }
    this._sinceTip[who] += meters;

    const since = this._sinceTip[who];

    if (since < TIP_EVERY_METERS) return;

    this._sinceTip[who] = 0;
    piece.lengthMeters = Math.min(
      since * TIP_OVERLAPS,
      LONGEST_TIP_PIECE_METERS,
    );
    // Nearly at rest, and still along the way that it came
    flight.copy(velocity).multiplyScalar(0.02);
    for (let index = 0; index < WING_TIPS.length; index += 1) {
      // No tip, no trail: the wings come first of all parts
      if (isLost(airframe, PARTS[index]!)) continue;

      place
        .copy(WING_TIPS[index]!)
        .applyQuaternion(attitude)
        .add(position)
        .addScaledVector(
          velocity,
          (TIP_LEADS_METERS - piece.lengthMeters / 2) / velocity.length(),
        );
      this._particles.emit(piece, place, flight);
    }
  }

  /**
   * @param isLeaking Whether only its leaks are of particles, and `JetDamage` has
   *   the rest
   * @hot
   */
  protected _smoulder(
    who: Who,
    jet: ShownJet,
    seconds: number,
    isLeaking: boolean,
  ): void {
    const every = this._smokeEveryMeters * DAMAGE_SMOKE_SPACING;
    const speed = jet.velocity.length();
    let until = this._untilSmoke[who] - speed * seconds;

    // As many as its way since the last frame has room for
    while (until <= 0) {
      this._puff(jet, speed > 0 ? until / speed : 0, isLeaking);
      until += every * (1 + eitherWay() * SPACING_VARIES);
    }
    this._untilSmoke[who] = until;
  }

  /**
   * Lets one puff out of each place that burns, smokes or leaks.
   * @param since When, in seconds from now: none, or less
   * @hot
   */
  protected _puff(jet: ShownJet, since: number, isLeaking: boolean): void {
    for (const outlet of OUTLETS) {
      const { substance } = outlet;

      if (isLeaking && substance !== "fuel") continue;

      const strength = outlet.strengthOf(jet);

      if (strength <= 0) continue;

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
   * `MissileTrails` has their smoke, but where there is no time for that, it is these puffs.
   * @hot
   */
  protected _trail(missiles: ShownFight["missiles"]): void {
    const hasPuffs = !drawsSmoke();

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
   * @param seat Where a side's jet is drawn
   * @param inFull The other jet whose flares `Flares` shows
   */
  show(
    event: FightEvent,
    seat: (side: Side) => Who,
    fight: ShownFight,
    inFull: Who = "foe",
  ): void {
    switch (event.type) {
      case "hit": {
        const struck = jetOf(fight, seat(event.on));

        if (!struck.isSeen) break;
        if (event.weapon === "gun") this._strikes.strike(struck, event.place);
        else this._strike(struck, event);
        break;
      }
      case "missileEnded": {
        const last = this._trails.get(event.missile);

        if (last) this._burst(last);
        break;
      }
      case "chaffReleased":
        this._glitter(jetOf(fight, seat(event.by)));
        break;
      case "decoyReleased": {
        const who = seat(event.by);

        if (who !== "own" && who !== inFull) this._flare(jetOf(fight, who));
        break;
      }
      case "launched":
      case "targetDowned":
      case "downed":
        // Its trail tells, and `Theatre` tells who falls
        break;
    }
  }

  /** Where a missile struck: at its middle if nobody says. Its blast hides the rest. */
  protected _strike(
    { position, attitude, velocity }: ShownJet,
    { place: struckAt }: Pick<Hit, "place">,
  ): void {
    place.set(0, 0, 0);
    if (struckAt) place.fromArray(struckAt);
    place.applyQuaternion(attitude).add(position);
    this._spark(place, velocity, HIT_SPARKS, 60);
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

  /** The flares of a jet that is drawn simply: bright points that fall behind. */
  protected _flare({ isSeen, position, attitude, velocity }: ShownJet): void {
    if (!isSeen) return;

    place.copy(TAIL).applyQuaternion(attitude).add(position);
    for (let i = 0; i < FAR_FLARES; i += 1) {
      flight.copy(velocity).multiplyScalar(FAR_FLARE_PACE);
      flight.y -= FAR_FLARE_FALLS;
      scatter(flight, FAR_FLARE_METERS_PER_SECOND);
      this._particles.emit(particleKinds.farFlare, place, flight);
    }
  }

  protected _burst(position: Vector3): void {
    this._blasts.explode(position, flight.set(0, 0, 0), MISSILE_BLAST);
  }
}
