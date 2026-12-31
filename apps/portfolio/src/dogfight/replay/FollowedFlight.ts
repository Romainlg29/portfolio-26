import { jetOf, type ShownJet } from "../combat/ShownFight";
import { SEATS, type Who } from "../combat/seats";
import type { Sky } from "../net/messages";
import type { ChasedMissile } from "../scene/MissileCamera";
import { Cast } from "./Cast";
import { type FlightMoment, killsOf, launchesOf } from "./flightMoments";
import { RecordedFlight } from "./RecordedFlight";
import type { Filmed, RigAngle, Staged, Subject } from "./ReplayCamera";
import type { FilmedJet, Loss, Team } from "./roster";
import { TrackedMissile } from "./TrackedMissile";
import { type Angle, type Launch, useFlightReplay } from "./useFlightReplay";

/** As far as the fastest missile comes between two frames, and a little more. */
const HITS_WITHIN_METERS = 200;

/** What the angles are that have no camera of their own. */
const isRigged = (angle: Angle): angle is RigAngle =>
  angle !== "chase" && angle !== "cinematic" && angle !== "orbit";

/**
 * A recorded flight with somebody in it who is followed: whom and what a camera
 * is to look at, by what was chosen and by what happens.
 */
export class FollowedFlight extends RecordedFlight implements Filmed, Staged {
  protected _hasEnded = false;
  protected readonly _missileTeams = new Map<number, Team>();
  protected _launches: readonly Launch[] = [];
  protected _kills: readonly number[] = [];
  protected readonly _tracked = new TrackedMissile();
  protected readonly _cast = new Cast(this, this._tracked);
  protected _isAmongMany = false;
  /** The loss that the camera is on, of whom is followed or by them */
  protected _loss: Loss | null = null;

  /** What the flight was flown in. */
  override get sky(): Sky {
    return useFlightReplay.getState().sky ?? this._before.sky;
  }

  /** When jets were lost, the last of them perhaps at the end. */
  get kills(): readonly number[] {
    return this._kills;
  }

  /** Among many: those of the visitor. */
  get ownKills(): readonly number[] {
    return this._isAmongMany
      ? this.kills.filter((seconds) => this.isWonAt(seconds))
      : [];
  }

  /** The jet to come back to from a missile. */
  get jet(): Who {
    return this._cast.jet;
  }

  /** Whether it is the visitor who shot somebody down at a moment of `kills`. */
  isWonAt(kill: number): boolean {
    if (!this._isAmongMany) {
      return kill < this._endSeconds || this._fallen.foe;
    }

    const { by = null, who = "own" } = this._lossAt(kill) ?? {};

    return by === "own" && !this._cast.areFriends("own", who);
  }

  /** Who is lost at a moment of `kills`. */
  victimAt(kill: number): Who {
    if (this._isAmongMany) return this._lossAt(kill)?.who ?? "own";

    return this.isWonAt(kill) ? "foe" : "own";
  }

  /** Whom to follow to see that: between two the visitor, or else who did it. */
  leadAt(kill: number): Who {
    if (!this._isAmongMany) return "own";

    return this._lossAt(kill)?.by ?? this.victimAt(kill);
  }

  /** The one that is only chased, if that is what was chosen. */
  get chased(): Subject | null {
    const { angle } = useFlightReplay.getState();
    const hasLine = !this._isOnMissile || this._targetOfMissile !== null;
    const isOnLine = angle === "cinematic" && hasLine && !this.isHeld;

    return isOnLine ? null : this.subject;
  }

  /** The missile that is followed the way that it flies. */
  get chasedMissile(): ChasedMissile | null {
    const isBehind = useFlightReplay.getState().angle === "chase";

    return isBehind && this._isOnMissile ? this._tracked : null;
  }

  /** What was chosen to be followed. */
  get subject(): Subject {
    return this._isOnMissile ? this._tracked : this._followed;
  }

  get trackedMissile(): number | null {
    return this._isOnMissile ? this._tracked.id : null;
  }

  get isOrbiting(): boolean {
    return useFlightReplay.getState().angle === "orbit";
  }

  get rigAngle(): RigAngle | null {
    const { angle } = useFlightReplay.getState();

    return isRigged(angle) ? angle : null;
  }

  get staged(): Staged {
    return this;
  }

  get lens(): number {
    return useFlightReplay.getState().lens;
  }

  /** Whom the missile that is followed goes for, while they are there. */
  get target(): Subject | null {
    return this._isOnMissile ? this._targetOfMissile : null;
  }

  /** The missile is gone, and for a moment its end is looked at. */
  get isHeld(): boolean {
    return this._isOnMissile && this._tracked.isOver;
  }

  get shooter(): Subject {
    if (this._isOnMissile) return this._tracked;
    if (this._loss) return this._cast.shooterOf(this._loss);

    return this._other.isSeen ? this._followed : this._other;
  }

  get victim(): Subject {
    if (this._isOnMissile) {
      return this._targetOfMissile ?? this._tracked;
    }
    if (this._loss) return this._seat(this._loss.who);

    // Alone, it is seen from beside
    return this._other.isSeen ? this._other : this._followed;
  }

  get secondsFromEnd(): number {
    return this._loss ? this._seconds - this._loss.seconds : -Infinity;
  }

  /**
   * The one that a jet has to do with: of those against it that are there, the
   * nearest.
   */
  otherOf(who: Who): ShownJet | null {
    const { position } = this._seat(who);
    let nearest: ShownJet | null = null;
    let least = Infinity;

    for (const seat of SEATS) {
      const other = jetOf(this, seat);
      const meters = other.position.distanceTo(position);
      const isFoe = !this._cast.areFriends(seat, who);

      if (!isFoe || !other.isSeen || meters >= least) continue;

      nearest = other;
      least = meters;
    }

    return nearest;
  }

  /**
   * Whose side a missile is on.
   * @hot
   */
  teamOfMissile(id: number): Team {
    return this._missileTeams.get(id) ?? "foe";
  }

  /**
   * Tells the controls which missiles there are, once they are others.
   * @hot
   */
  protected _tellAirborne(): void {
    const { airborne } = useFlightReplay.getState();
    let isAsTold = airborne.length === this._missiles.size;

    for (const id of airborne) isAsTold &&= this._missiles.has(id);
    if (!isAsTold) this._listAirborne();
  }

  protected _listAirborne(): void {
    useFlightReplay.setState({
      airborne: [...this._missiles.keys()].toSorted((one, next) => one - next),
    });
  }

  protected get _followed(): ShownJet {
    const { jet } = this._cast;
    const followed = this._seat(jet);

    return followed.isSeen || this._bodies.has(jet) ? followed : this.own;
  }

  protected get _isOnMissile(): boolean {
    return useFlightReplay.getState().followed === "missile";
  }

  /** Whom it goes for, while they are there. */
  protected get _targetOfMissile(): ShownJet | null {
    const { prey } = this._cast;

    return prey.isSeen ? prey : null;
  }

  protected get _other(): ShownJet {
    return this._cast.rival;
  }

  /** Nothing tells which missile it was, but one that is near. */
  protected _takeHit(struck: ShownJet): void {
    const meters = this._tracked.position.distanceTo(struck.position);

    if (this._isOnMissile && meters < HITS_WITHIN_METERS) {
      this._tracked.strike(struck);
    }
  }

  /** Takes in who is in it, and what they do. */
  protected _castFor(
    jets: readonly FilmedJet[],
    moments: readonly FlightMoment[],
  ): void {
    const teams = new Map(jets.map(({ who, team }) => [who, team] as const));

    this._launches = launchesOf(moments);
    this._kills = killsOf(moments);
    this._missileTeams.clear();
    for (const { missile, by } of this._launches) {
      this._missileTeams.set(missile, teams.get(by) ?? "foe");
    }
  }

  protected _lossAt(kill: number): Loss | null {
    const losses = this._cast.losses.filter(({ seconds }) => seconds === kill);

    return losses.find(({ by }) => by === "own") ?? losses[0] ?? null;
  }
}
