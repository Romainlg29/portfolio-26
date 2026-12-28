import type { Rules } from "../flight/Rules";
import { fallenOf } from "../combat/fallenOf";
import { SEATS, type Who } from "../combat/seats";
import { ShownJet } from "../combat/ShownFight";
import { scoreOf } from "../flights/scoreOf";
import type { Side, Sky } from "../net/messages";
import { FlightFrame, isSameJet } from "./FlightFrame";
import { glideJet } from "./glide";
import { NOBODY, ReplayedFight } from "./ReplayedFight";

/** As the rules record: every fourth step of sixty a second. */
export const FRAMES_A_SECOND = 15;

/**
 * A recording of a whole flight, at one moment of it. Only the two frames round
 * that are kept, so it can be of any length.
 */
export class RecordedFlight extends ReplayedFight {
  readonly jet3 = new ShownJet();
  readonly jet4 = new ShownJet();
  readonly jet5 = new ShownJet();
  readonly jet6 = new ShownJet();
  readonly jet7 = new ShownJet();
  readonly jet8 = new ShownJet();

  protected readonly _rules: Rules;
  protected _side: Side = "one";
  protected _before = new FlightFrame();
  protected _after = new FlightFrame();
  protected _index = 0;
  protected _frames = 0;
  protected _startSeconds = 0;
  protected _endSeconds = 0;
  /** Since the start of the flight, and past its end while a jet burns */
  protected _seconds = 0;

  constructor(rules: Rules) {
    super((x, z) => rules.groundHeight(x, z));
    this._rules = rules;
  }

  /** The visitor's, in the fight that is shown. */
  get side(): Side {
    return this._side;
  }

  /** In seconds from the start of the flight, and past its end. */
  get seconds(): number {
    return this._seconds;
  }

  get endSeconds(): number {
    return this._endSeconds;
  }

  /** What the flight was flown in. */
  get sky(): Sky {
    return this._before.sky;
  }

  /** What its wind is worked out from. */
  get windSeed(): number | null {
    return this._before.windSeed;
  }

  /** Where it is by the clock of the flight. */
  get skySeconds(): number {
    return this._startSeconds + this._seconds;
  }

  protected _load(file: Uint8Array, side: Side, isAmongMany: boolean): boolean {
    this._side = side;
    this._frames = this._openFile(file);
    // One frame is a picture, and no flight
    if (this._frames < 2) return false;

    const { _before: first, _after: last, _rules: rules } = this;
    const areRead =
      first.read(rules, 0, side) && last.read(rules, this._frames - 1, side);

    if (!areRead) return false;

    const { winner = null, ending } = last.end ?? {};

    this._startSeconds = first.seconds;
    this._endSeconds = last.seconds - first.seconds;
    // Among many, each was lost on the way
    this._fallen =
      ending && !isAmongMany
        ? fallenOf({
            type: "ended",
            score: scoreOf(winner, side),
            ending,
            rating: null,
          })
        : NOBODY;

    return this._endSeconds > 0;
  }

  protected _openFile(file: Uint8Array): number {
    try {
      return this._rules.openRecording(file);
    } catch {
      return 0;
    }
  }

  /** The frame that a moment comes after. There is always one after it. */
  protected _indexAt(seconds: number): number {
    return Math.min(Math.floor(seconds * FRAMES_A_SECOND), this._frames - 2);
  }

  protected _readFrom(index: number): void {
    this._index = index;
    this._before.read(this._rules, index, this._side);
    this._readAfter();
  }

  /** Has the later of the two be the earlier one, and reads the next. */
  protected _readOn(): void {
    const { _before: before, _after: after } = this;

    this._before = after;
    this._after = before;
    this._index += 1;
    this._readAfter();
  }

  protected _readAfter(): void {
    this._after.read(this._rules, this._index + 1, this._side);
  }

  /** @hot */
  protected _showMoment(): void {
    const { _before: before, _after: after, _moment: moment } = this;
    const length = Math.max(after.seconds - before.seconds, 1e-6);
    const since = this._startSeconds + this._seconds - before.seconds;
    const share = Math.min(Math.max(since / length, 0), 1);

    moment.share = share;
    moment.seconds = length;
    for (const who of SEATS) this._showJet(who);
    this._showMissiles(before, after, share);
  }

  /** @hot */
  protected _showJet(who: Who): void {
    const { _moment: moment } = this;
    const jet = this._seat(who);
    const before = this._before[who];
    const after = this._after[who];

    if (isSameJet(before, after)) glideJet(jet, before, after, moment);
    else if (before.isSeen) {
      jet.copy(before);
      jet.position.addScaledVector(jet.velocity, moment.share * moment.seconds);
    } else {
      // Where it was last seen, its fire is
      jet.isSeen = false;
    }
  }
}
