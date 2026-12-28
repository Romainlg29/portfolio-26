import type { ShownJet } from "../combat/ShownFight";
import { fallenOf } from "../combat/fallenOf";
import { readHeader } from "../flights/readHeader";
import { scoreOf } from "../flights/scoreOf";
import type { ListedFlight } from "../flights/flight";
import type { Rules } from "../flight/Rules";
import type { Side, Sky } from "../net/messages";
import type { ChasedMissile } from "../scene/MissileCamera";
import { FlightFrame, isSameJet, loadBetween } from "./FlightFrame";
import { FilmLabels } from "./FilmLabels";
import { downedIn, launchesOf, markFlight } from "./markFlight";
import { Orbit } from "./Orbit";
import type { Filmed, Subject } from "./ReplayCamera";
import {
  AFTERMATH_SECONDS,
  NOBODY,
  ReplayedFight,
  type ReplayListener,
} from "./ReplayedFight";
import { TrackedMissile } from "./TrackedMissile";
import {
  type Launch,
  type Shot,
  type Speed,
  useFlightReplay,
} from "./useFlightReplay";

/** As the rules record: every fourth step of sixty a second. */
const FRAMES_A_SECOND = 15;
/** How often the controls are told where it is. */
const TELLS_EVERY_SECONDS = 1 / 8;
/** A missile is then ahead of its jet, and the camera behind it not inside of that. */
const AFTER_LAUNCH_SECONDS = 0.8;
/** As far as the fastest missile comes between two frames, and a little more. */
const HITS_WITHIN_METERS = 200;
/** From here on the one who falls is looked at, as in the replay of an end. */
const LOOKS_AT_END_SECONDS = 4;

const silent: ReplayListener = {
  onCut: () => {},
  onEvent: () => {},
  onFall: () => {},
};

/**
 * Shows a whole flight again from its recording, which the rules read. Only the
 * two frames round the moment shown are kept, so it can be of any length.
 */
export class FlightReplay extends ReplayedFight implements Filmed {
  /** How much of the picture its controls are over, from below */
  coveredPixels = 0;
  /** How fast a clip has it go by, beside the speed that was chosen */
  pace = 1;
  readonly orbit = new Orbit();
  readonly labels = new FilmLabels();

  protected readonly _rules: Rules;
  protected _listener = silent;
  protected _side: Side = "one";
  protected _before = new FlightFrame();
  protected _after = new FlightFrame();
  protected _index = 0;
  protected _frames = 0;
  protected _startSeconds = 0;
  protected _endSeconds = 0;
  /** Since the start of the flight, and past its end while a jet burns */
  protected _seconds = 0;
  protected _hasEnded = false;
  protected _launches: readonly Launch[] = [];
  protected _kills: readonly number[] = [];
  protected readonly _tracked = new TrackedMissile();
  /** The jet to come back to from a missile */
  protected _jet: "own" | "foe" = "own";
  protected _untilTold = 0;

  constructor(rules: Rules) {
    super((x, z) => rules.groundHeight(x, z));
    this._rules = rules;
  }

  get isOpen(): boolean {
    return useFlightReplay.getState().flight !== null;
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

  /** When jets were lost, the last of them perhaps at the end. */
  get kills(): readonly number[] {
    return this._kills;
  }

  /** Whether it is the other one who is lost at a moment of `kills`. */
  isWonAt(kill: number): boolean {
    return kill < this._endSeconds || this._fallen.foe;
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

  /** The one that is only chased, if that is what was chosen. */
  get chased(): Subject | null {
    const { shot } = useFlightReplay.getState();
    const hasLine = !this._isOnMissile || this._targetOfMissile !== null;
    const isOnLine = shot === "cinematic" && hasLine && !this.isHeld;

    return isOnLine ? null : this.subject;
  }

  /** The missile that is followed the way that it flies. */
  get chasedMissile(): ChasedMissile | null {
    const isBehind = useFlightReplay.getState().shot === "chase";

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
    return useFlightReplay.getState().shot === "orbit";
  }

  /** The missile is gone, and for a moment its end is looked at. */
  get isHeld(): boolean {
    return this._isOnMissile && this._tracked.isOver;
  }

  get shooter(): Subject {
    if (this._isOnMissile) return this._tracked;
    if (this._isAtEnd) return this._fallen.foe ? this.own : this.foe;

    return this._other.isSeen ? this._followed : this._other;
  }

  get victim(): Subject {
    if (this._isOnMissile) {
      return this._targetOfMissile ?? this._tracked;
    }
    if (this._isAtEnd) return this._fallen.foe ? this.foe : this.own;

    // Alone, it is seen from beside
    return this._other.isSeen ? this._other : this._followed;
  }

  get secondsFromEnd(): number {
    return this._hasFall ? this._seconds - this._endSeconds : -Infinity;
  }

  protected get _hasFall(): boolean {
    return this._fallen.own || this._fallen.foe;
  }

  protected get _isAtEnd(): boolean {
    return this.secondsFromEnd > -LOOKS_AT_END_SECONDS;
  }

  protected get _followed(): ShownJet {
    const isFoeThere = this.foe.isSeen || (this._hasEnded && this._fallen.foe);

    return this._jet === "foe" && isFoeThere ? this.foe : this.own;
  }

  protected get _isOnMissile(): boolean {
    return useFlightReplay.getState().followed === "missile";
  }

  /** Whom it goes for, while they are there. */
  protected get _targetOfMissile(): ShownJet | null {
    const { id } = this._tracked;
    const isOwn = id !== null && this._before.ownMissiles.has(id);
    const target = isOwn ? this.foe : this.own;

    return target.isSeen ? target : null;
  }

  protected get _other(): ShownJet {
    return this._followed === this.own ? this.foe : this.own;
  }

  /**
   * Tells what happens in the flight from now on.
   * @returns How to stop
   */
  listen(listener: ReplayListener): () => void {
    this._listener = listener;

    return () => {
      if (this._listener === listener) this._listener = silent;
    };
  }

  /**
   * Opens a recording, and shows it from its start.
   * @returns Whether it is one that can be shown
   */
  open(
    file: Uint8Array,
    { side, opponent }: Pick<ListedFlight, "side" | "opponent">,
  ): boolean {
    const header = readHeader(file);

    this.close();
    if (!header || !this._load(file, side)) return false;

    const { _startSeconds: startSeconds, _endSeconds: endSeconds } = this;

    this._launches = launchesOf(header.events, startSeconds);
    this._kills = [
      ...downedIn(header.events, startSeconds),
      ...(this._hasFall ? [endSeconds] : []),
    ];
    this.pace = 1;
    this._jet = "own";
    useFlightReplay.setState({
      flight: {
        opponent,
        hasFoe: header.rangeHasTargets !== false,
        hasMissiles: this._launches.length > 0,
        endSeconds,
        marks: markFlight(header.events, startSeconds, endSeconds),
      },
      loading: null,
      failed: null,
      isPlaying: true,
      speed: 1,
      followed: "own",
      missile: null,
      shot: "chase",
    });
    this.seek(0);

    return true;
  }

  close(): void {
    useFlightReplay.setState({
      flight: null,
      loading: null,
      failed: null,
      isPlaying: false,
      seconds: 0,
    });
    this._missiles.clear();
  }

  /** Goes on, or waits. From the end it begins again. */
  togglePlay(): void {
    const { isPlaying } = useFlightReplay.getState();

    if (!isPlaying && this._seconds >= this._endSeconds) this.seek(0);
    useFlightReplay.setState({ isPlaying: !isPlaying });
  }

  /** Goes to a moment, in seconds from the start of the flight. */
  seek(seconds: number): void {
    if (!this.isOpen) return;

    this._seconds = Math.min(Math.max(seconds, 0), this._endSeconds);
    this._hasEnded = false;
    this._missiles.clear();
    this._readFrom(this._indexAt(this._seconds));
    this._showMoment();
    this._track(0);
    // Before it was launched, or after it ended, there is nothing to wait for
    if (this.isHeld) this.follow(this._jet);
    this._listener.onCut();
    this._tellTime();
  }

  /** Goes on by so many seconds from where it is, or back. */
  skip(seconds: number): void {
    this.seek(Math.min(this._seconds, this._endSeconds) + seconds);
  }

  setSpeed(speed: Speed): void {
    useFlightReplay.setState({ speed });
  }

  follow(jet: "own" | "foe"): void {
    this._jet = jet;
    useFlightReplay.setState({ followed: jet, missile: null });
  }

  /** Follows a missile that is in the air, until a moment after its end. */
  followMissile(id: number): void {
    this._tracked.choose(id);
    this._track(0);
    useFlightReplay.setState({ followed: "missile", missile: id });
  }

  /**
   * Follows a missile in the air, and another of them if it already does.
   * When there is none, it goes to the next launch, and from the last to the
   * first.
   */
  followNextMissile(): void {
    const { trackedMissile } = this;
    const others = [...this._missiles.keys()]
      .filter((id) => id !== trackedMissile)
      .toSorted((one, other) => one - other);
    const next =
      others.find((id) => id > (trackedMissile ?? -1)) ?? others[0] ?? null;

    if (next !== null) {
      this.followMissile(next);

      return;
    }

    const launch =
      this._launches.find(({ seconds }) => seconds > this._seconds) ??
      this._launches[0];

    if (!launch) return;

    this.followMissile(launch.missile);
    this.seek(launch.seconds + AFTER_LAUNCH_SECONDS);
  }

  /** Has the visitor's hand take the camera from where it is, and turn it. */
  turn(rightPixels: number, downPixels: number): void {
    this.film("orbit");
    this.orbit.turn(rightPixels, downPixels);
  }

  /** @param times Of the distance there is: under 1 it comes nearer */
  zoom(times: number): void {
    this.film("orbit");
    this.orbit.zoom(times);
  }

  film(shot: Shot): void {
    useFlightReplay.setState({ shot });
  }

  /**
   * Goes on by a frame.
   * @returns The seconds that went by in the flight
   * @hot
   */
  advance(seconds: number): number {
    const { isPlaying, speed } = useFlightReplay.getState();

    if (!isPlaying) return 0;

    const passed = seconds * speed * this.pace;

    this._seconds += passed;
    if (this._hasEnded) this._flyOn(passed);
    else this._playMoment();
    this._track(passed);

    this._untilTold -= seconds;
    if (this._untilTold <= 0) this._tellTime();
    if (this._hasEnded) this._stopWhenDone();

    return passed;
  }

  protected _load(file: Uint8Array, side: Side): boolean {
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
    this._fallen = ending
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
    const { _before: before, _after: after } = this;

    after.read(this._rules, this._index + 1, this._side);
    if (!isSameJet(before.foe, after.foe)) return;

    before.foe.loadFactor = loadBetween(
      before.foe.velocity,
      after.foe.velocity,
      Math.max(after.seconds - before.seconds, 1 / FRAMES_A_SECOND),
    );
  }

  /** Shows the moment, and tells all that has happened on the way to it. */
  protected _playMoment(): void {
    const wanted = this._indexAt(this._seconds);

    while (this._index < wanted) {
      this._readOn();
      this._showMoment();
      this._tellEvents(this._before);
    }
    this._showMoment();
    if (this._seconds >= this._endSeconds) this._end();
  }

  /** @hot */
  protected _showMoment(): void {
    const { _before: before, _after: after } = this;
    const length = Math.max(after.seconds - before.seconds, 1e-6);
    const since = this._startSeconds + this._seconds - before.seconds;
    const share = Math.min(Math.max(since / length, 0), 1);

    this.own.between(before.own, after.own, share);
    if (isSameJet(before.foe, after.foe)) {
      this.foe.between(before.foe, after.foe, share);
    } else if (before.foe.isSeen) {
      this.foe.copy(before.foe);
      this.foe.position.addScaledVector(this.foe.velocity, share * length);
    } else {
      // Where it was last seen, its fire is
      this.foe.isSeen = false;
    }
    this._showMissiles(before, after, share);
  }

  protected _tellEvents({ events }: FlightFrame): void {
    for (const event of events) {
      this._listener.onEvent(event);
      if (event.type === "hit" && event.weapon !== "gun") {
        this._takeHit(event.on === this._side ? this.own : this.foe);
      }
    }
  }

  /** Nothing tells which missile it was, but one that is near. */
  protected _takeHit(struck: ShownJet): void {
    const meters = this._tracked.position.distanceTo(struck.position);

    if (this._isOnMissile && meters < HITS_WITHIN_METERS) {
      this._tracked.strike(struck);
    }
  }

  /** @hot */
  protected _track(seconds: number): void {
    const { _tracked: tracked } = this;

    if (tracked.id === null) return;

    tracked.follow(this._missiles.get(tracked.id), seconds);
    // After the end of the flight there is nothing else to come back to
    if (this._isOnMissile && tracked.isDone && !this._hasEnded) {
      this.follow(this._jet);
    }
  }

  protected _end(): void {
    this._hasEnded = true;
    // The last hit is told after the last picture of it
    this._tellEvents(this._after);
    // It was another one that ended the flight
    if (this._isOnMissile && !this._tracked.hasHit && this._hasFall) {
      this.follow(this._fallen.foe ? "foe" : "own");
    }
    this._fall(this._listener.onFall);
  }

  protected _stopWhenDone(): void {
    const isBurning =
      this._hasFall && this._seconds < this._endSeconds + AFTERMATH_SECONDS;

    if (isBurning) return;

    useFlightReplay.setState({ isPlaying: false });
    this._tellTime();
  }

  protected _tellTime(): void {
    this._untilTold = TELLS_EVERY_SECONDS;
    useFlightReplay.setState({
      seconds: Math.min(this._seconds, this._endSeconds),
    });
  }
}
