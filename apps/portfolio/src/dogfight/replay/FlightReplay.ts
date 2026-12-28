import type { ShownJet } from "../combat/ShownFight";
import { SEATS, seatOf, type Who } from "../combat/seats";
import { type FlightHeader, readHeader } from "../flights/readHeader";
import type { ListedFlight } from "../flights/flight";
import type { ChasedMissile } from "../scene/MissileCamera";
import { Cast } from "./Cast";
import type { FlightFrame } from "./FlightFrame";
import { FilmLabels } from "./FilmLabels";
import { downedIn, launchesOf, markFlight } from "./markFlight";
import { Orbit } from "./Orbit";
import { RecordedFlight } from "./RecordedFlight";
import type { Filmed, Subject } from "./ReplayCamera";
import { type Loss, lossesOf, rosterOf, teamsOf } from "./roster";
import { AFTERMATH_SECONDS, type ReplayListener } from "./ReplayedFight";
import { TrackedMissile } from "./TrackedMissile";
import {
  type Launch,
  type Shot,
  type Speed,
  useFlightReplay,
} from "./useFlightReplay";

/** How often the controls are told where it is. */
const TELLS_EVERY_SECONDS = 1 / 8;
/** A missile is then ahead of its jet, and the camera behind it not inside of that. */
const AFTER_LAUNCH_SECONDS = 0.8;
/** As far as the fastest missile comes between two frames, and a little more. */
const HITS_WITHIN_METERS = 200;
/** Lost this short before the end, it burns on after it. */
const LOST_AT_END_SECONDS = 1;

export type FilmListener = ReplayListener & {
  /** By itself, the camera is on something else than before */
  onTurn: () => void;
};

const silent: FilmListener = {
  onCut: () => {},
  onEvent: () => {},
  onFall: () => {},
  onTurn: () => {},
};

/** Shows a whole flight again from its recording, as its controls have it. */
export class FlightReplay extends RecordedFlight implements Filmed {
  /** How much of the picture its controls are over, from below */
  coveredPixels = 0;
  /** How fast a clip has it go by, beside the speed that was chosen */
  pace = 1;
  readonly orbit = new Orbit();
  readonly labels = new FilmLabels();

  protected _listener: FilmListener = silent;
  protected _hasEnded = false;
  protected _launches: readonly Launch[] = [];
  protected _kills: readonly number[] = [];
  protected readonly _tracked = new TrackedMissile();
  protected readonly _cast = new Cast(this, this._tracked);
  protected _isAmongMany = false;
  /** The loss that the camera is on, of whom is followed or by them */
  protected _loss: Loss | null = null;
  protected _untilTold = 0;

  get isOpen(): boolean {
    return useFlightReplay.getState().flight !== null;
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

  protected get _hasFall(): boolean {
    const lastSeconds = this._cast.losses.at(-1)?.seconds ?? -Infinity;

    return lastSeconds > this._endSeconds - LOST_AT_END_SECONDS;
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

  /**
   * Tells what happens in the flight from now on.
   * @returns How to stop
   */
  listen(listener: FilmListener): () => void {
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
    flown: Pick<ListedFlight, "side" | "opponent" | "players">,
  ): boolean {
    const { side, opponent } = flown;
    const header = readHeader(file);

    this.close();
    if (!header) return false;
    if (!this._load(file, side, header.teams.length > 0)) return false;

    const { _startSeconds: startSeconds, _endSeconds: endSeconds } = this;

    const losses = this._findLosses(header);

    this._isAmongMany = header.teams.length > 0;
    this._launches = launchesOf(header.events, startSeconds, side);
    this._kills = [
      ...downedIn(header.events, startSeconds),
      ...losses.map(({ seconds }) => seconds),
    ];
    this._cast.open(teamsOf(header, side), losses);
    this.pace = 1;
    useFlightReplay.setState({
      flight: {
        opponent,
        jets: rosterOf(header, flown),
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
    this._bodies.clear();
    this._readFrom(this._indexAt(this._seconds));
    // Of one that is lost by now there is only where it was
    this.own.copy(this._before.own);
    this._showMoment();
    this._track(0);
    this._cast.recast(this._seconds);
    // Before it was launched, or after it ended, there is nothing to wait for
    if (this.isHeld) this._comeBack();
    this._tellFollowed();
    this._lookAtLoss();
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

  /** Follows a jet, and among many another one once that is lost. */
  follow(jet: Who): void {
    this._cast.choose(jet, this._seconds);
    this._comeBack();
    this._lookAtLoss();
  }

  /** Follows the next of the other jets that fly. */
  followNextJet(): void {
    const from = SEATS.indexOf(this._cast.jet);
    const order = [...SEATS.slice(from + 1), ...SEATS.slice(1, from + 1)];
    const next = order.find((who) => this._seat(who).isSeen) ?? "foe";

    this.follow(next);
  }

  /** Follows a missile that is in the air, until a moment after its end. */
  followMissile(id: number): void {
    this._tracked.choose(id);
    this._cast.chooseLauncher(
      this._launches.find(({ missile }) => missile === id)?.by ?? "foe",
    );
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
    else {
      this._playMoment();
      // As its pieces do, which fall all of the frame that it was lost in
      this._sink(passed);
    }
    this._track(passed);
    if (!this._hasEnded) this._cast.advance(this._seconds);
    this._tellFollowed();
    this._lookAtLoss();

    this._untilTold -= seconds;
    if (this._untilTold <= 0) this._tellTime();
    if (this._hasEnded) this._stopWhenDone();

    return passed;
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

  protected _tellEvents({ events }: FlightFrame): void {
    for (const event of events) {
      this._listener.onEvent(event);
      if (event.type === "hit" && event.weapon !== "gun") {
        this._takeHit(this._seat(seatOf(event.on, this._side)));
      }
      if (event.type === "downed") {
        this._bringDown(seatOf(event.side, this._side));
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
      this._comeBack();
    }
  }

  /** From a missile to the jet that was followed before. */
  protected _comeBack(): void {
    useFlightReplay.setState({ followed: this._cast.jet, missile: null });
  }

  /**
   * Among many it is another one's turn once one is lost.
   * @hot
   */
  protected _tellFollowed(): void {
    const { followed } = useFlightReplay.getState();

    if (followed !== "missile" && followed !== this._cast.jet) {
      this._comeBack();
    }
  }

  /**
   * Has the camera be on who is lost, and then go back to where it was.
   * @hot
   */
  protected _lookAtLoss(): void {
    const { _loss: before } = this;

    this._loss = this._cast.lossAt(this._seconds, this._hasEnded);

    const isBack = before !== null && this._loss !== before;

    if (isBack && useFlightReplay.getState().shot === "cinematic") {
      this._listener.onTurn();
    }
  }

  protected _lossAt(kill: number): Loss | null {
    const losses = this._cast.losses.filter(({ seconds }) => seconds === kill);

    return losses.find(({ by }) => by === "own") ?? losses[0] ?? null;
  }

  /** Between two the end tells of it, and among many each loss is written down. */
  protected _findLosses(header: FlightHeader): readonly Loss[] {
    const { own, foe } = this._fallen;

    if (header.teams.length > 0) {
      return lossesOf(header, this._side, this._startSeconds);
    }
    if (!own && !foe) return [];

    return [
      {
        seconds: this._endSeconds,
        who: foe ? "foe" : "own",
        by: foe ? "own" : "foe",
      },
    ];
  }

  protected _end(): void {
    this._hasEnded = true;
    // The last hit is told after the last picture of it
    this._tellEvents(this._after);
    // It was another one that ended the flight
    if (this._isOnMissile && !this._tracked.hasHit && this._hasFall) {
      this._cast.goTo(this._cast.losses.at(-1)!.who);
      this._comeBack();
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
