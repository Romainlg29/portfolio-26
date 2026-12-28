import type { Vector3 } from "three";
import { OTHERS, SEATS, type Who } from "../combat/seats";
import { jetOf, ShownJet, type ShownFight } from "../combat/ShownFight";
import type { Side } from "../net/messages";
import type { Loss } from "./roster";

/** From here on the one who falls is looked at, as in the replay of an end. */
const LOOKS_BEFORE_SECONDS = 4;
/** While others fly on: then there is more to see elsewhere. */
const LOOKS_AFTER_SECONDS = 3.5;
/** Of the way to the one that is looked at, how near another takes its place. */
const TAKES_OVER_SHARE = 0.5;

const NO_TEAMS: ReadonlyMap<Who, Side> = new Map();
/** In place of whoever shot, where nobody did. */
const NOBODY = new ShownJet();

/**
 * Who a flight that is shown again is about: the jet that is followed, and the
 * one that it has to do with. Among many the first can be lost while the others
 * fly on, and then it is another one's turn.
 */
export class Cast {
  protected readonly _fight: ShownFight;
  /** Where the missile is that is followed */
  protected readonly _missile: Pick<ShownJet, "position">;
  protected _teams = NO_TEAMS;
  protected _losses: readonly Loss[] = [];
  /** What the visitor asked for, to come back to it where it still flies */
  protected _chosen: Who = "own";
  protected _jet: Who = "own";
  protected _rival: Who = "foe";
  /** Whose missile is followed, and the jet that it seems to go for */
  protected _launcher: Who = "own";
  protected _prey: Who = "foe";

  constructor(fight: ShownFight, missile: Pick<ShownJet, "position">) {
    this._fight = fight;
    this._missile = missile;
  }

  /** The seat that is followed. */
  get jet(): Who {
    return this._jet;
  }

  get losses(): readonly Loss[] {
    return this._losses;
  }

  /** The nearest that is against the jet that is followed. */
  get rival(): ShownJet {
    return jetOf(this._fight, this._rival);
  }

  /** The nearest that a missile can be meant for. */
  get prey(): ShownJet {
    return jetOf(this._fight, this._prey);
  }

  open(teams: ReadonlyMap<Who, Side>, losses: readonly Loss[]): void {
    this._teams = teams;
    this._losses = losses;
    this._chosen = "own";
    this._jet = "own";
    this._rival = "foe";
    this._launcher = "own";
    this._prey = "foe";
  }

  /** Follows a jet from now on. One that is lost is come back to on a jump. */
  choose(who: Who, seconds: number): void {
    this._chosen = who;
    if (!this._isLost(who, seconds)) this._jet = who;
    this._look();
  }

  /** Follows a jet for the moment. */
  goTo(who: Who): void {
    this._jet = who;
    this._look();
  }

  /** Whose missile is followed from now on. */
  chooseLauncher(who: Who): void {
    this._launcher = who;
    this._look();
  }

  /** After a jump to another moment. */
  recast(seconds: number): void {
    this._jet = this._chosen;

    const loss = this._lossOf(this._chosen);

    if (loss && loss.seconds < seconds) this._jet = this._heirOf(loss);
    this._look();
  }

  /**
   * Goes on by a frame.
   * @param seconds Where the flight is
   * @hot
   */
  advance(seconds: number): void {
    const loss = this._lossOf(this._jet);

    if (loss && seconds > loss.seconds + LOOKS_AFTER_SECONDS) {
      this._jet = this._heirOf(loss);
    }
    this._look();
  }

  /**
   * The loss that is looked at, of the jet that is followed or by it.
   * @hot
   */
  lossAt(seconds: number, hasEnded: boolean): Loss | null {
    let found: Loss | null = null;

    for (const loss of this._losses) {
      const since = seconds - loss.seconds;
      const isNow =
        since > -LOOKS_BEFORE_SECONDS &&
        (hasEnded || since <= LOOKS_AFTER_SECONDS);

      if (!isNow) continue;
      if (loss.who === this._jet) return loss;
      if (loss.by === this._jet) found ??= loss;
    }

    return found;
  }

  /** Who did it, or one that nobody sees. */
  shooterOf({ by }: Loss): ShownJet {
    return by === null ? NOBODY : jetOf(this._fight, by);
  }

  areFriends(one: Who, other: Who): boolean {
    return this._teams.get(one) === this._teams.get(other);
  }

  /** @hot */
  protected _lossOf(who: Who): Loss | null {
    for (const loss of this._losses) if (loss.who === who) return loss;

    return null;
  }

  protected _isLost(who: Who, seconds: number): boolean {
    const loss = this._lossOf(who);

    return loss !== null && loss.seconds < seconds;
  }

  /** Whom to follow once one is lost: who did it, or whoever is near. */
  protected _heirOf({ who, by }: Loss): Who {
    if (by !== null && jetOf(this._fight, by).isSeen) return by;

    const { position } = jetOf(this._fight, who);
    let heir = who;
    let least = Infinity;

    for (const other of SEATS) {
      const jet = jetOf(this._fight, other);
      const meters = jet.position.distanceTo(position);

      if (other === who || !jet.isSeen || meters >= least) continue;

      heir = other;
      least = meters;
    }

    return heir;
  }

  /** @hot */
  protected _look(): void {
    const { _fight: fight } = this;

    this._rival = this._findFoe(
      this._jet,
      jetOf(fight, this._jet).position,
      this._rival,
    );
    this._prey = this._findFoe(
      this._launcher,
      this._missile.position,
      this._prey,
    );
  }

  /**
   * The nearest that is against somebody. Two that are about as near as each
   * other do not take turns.
   * @hot
   */
  protected _findFoe(who: Who, from: Vector3, now: Who): Who {
    const { _fight: fight, _teams: teams } = this;
    const isStill = now !== who && teams.get(now) !== teams.get(who);
    const jet = jetOf(fight, now);
    let found = isStill ? now : who === "own" ? OTHERS[0] : "own";
    let least =
      isStill && jet.isSeen
        ? jet.position.distanceTo(from) * TAKES_OVER_SHARE
        : Infinity;

    for (const other of SEATS) {
      const { isSeen, position } = jetOf(fight, other);
      const isFoe = teams.get(other) !== teams.get(who);
      const meters = position.distanceTo(from);

      if (!isSeen || !isFoe || other === now || meters >= least) continue;

      found = other;
      least = meters;
    }

    return found;
  }
}
