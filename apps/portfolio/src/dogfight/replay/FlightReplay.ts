import type { PerspectiveCamera } from "three";
import { jetOf, type ShownJet } from "../combat/ShownFight";
import { fallenOf } from "../combat/fallenOf";
import { readHeader } from "../flights/readHeader";
import { scoreOf } from "../flights/scoreOf";
import type { ListedFlight } from "../flights/flight";
import type { Rules } from "../flight/Rules";
import type { Side, Sky } from "../net/messages";
import { SEATS, type Who } from "../combat/seats";
import type { ChasedMissile } from "../scene/MissileCamera";
import { FlightFrame, isSameJet } from "./FlightFrame";
import { Director } from "./Director";
import type { Cut } from "./directFlight";
import { launchesOf, lossesOf, readMoments } from "./flightMoments";
import { FlightTracks } from "./FlightTracks";
import { paceAmong } from "./slowMotion";
import { glideJet } from "./glide";
import { Orbit } from "./Orbit";
import type {
  Filmed,
  ReplayCamera,
  RigAngle,
  Staged,
  Subject,
} from "./ReplayCamera";
import {
  AFTERMATH_SECONDS,
  NOBODY,
  ReplayedFight,
  type ReplayListener,
} from "./ReplayedFight";
import { TrackedMissile } from "./TrackedMissile";
import {
  type Angle,
  AS_OPENED,
  type FilmedJet,
  type Launch,
  type Section,
  type Shot,
  type Speed,
  useFlightReplay,
} from "./useFlightReplay";
import { useFilmOptions } from "./useFilmOptions";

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

/** Who can be lost as a flight ends. */
const LOSABLE = ["own", "foe"] as const;

const silent: ReplayListener = {
  onCut: () => {},
  onEvent: () => {},
  onFall: () => {},
};

/** The cameras that a hand can turn in place, and zoom. */
export type FilmHand = Pick<ReplayCamera, "turn" | "zoom" | "flown">;

/** Is told of each frame of a flight that is shown again, once it is placed. */
export type Overlay = {
  show: (camera: PerspectiveCamera, film: FlightReplay) => void;
};

/** What the angles are that have no camera of their own. */
const isRigged = (angle: Angle): angle is RigAngle =>
  angle !== "chase" && angle !== "cinematic" && angle !== "orbit";

/** Until there is more to know of them, a flight is one between two. */
const jetsOf = (opponent: string, hasFoe: boolean): readonly FilmedJet[] => [
  { who: "own", callsign: "You", team: "own" },
  ...(hasFoe ? [{ who: "foe", callsign: opponent, team: "foe" } as const] : []),
];

/**
 * Shows a whole flight again from its recording, which the rules read. Only the
 * two frames round the moment shown are kept, so it can be of any length.
 */
export class FlightReplay extends ReplayedFight implements Filmed, Staged {
  /** How much of the picture its controls are over, from below */
  coveredPixels = 0;
  /** How fast a clip has it go by, beside the speed that was chosen */
  pace = 1;
  readonly orbit = new Orbit();
  /** What is told of over the picture, for each frame of it */
  readonly overlays = new Set<Overlay>();
  readonly tracks: FlightTracks;
  /** The camera that films it, for a hand to turn */
  hand: FilmHand | null = null;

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
  protected _jet: Who = "own";
  protected _untilTold = 0;
  /** What a step goes on by while it waits */
  protected _owedSeconds = 0;
  protected readonly _director = new Director({
    film: (cut) => this._shoot(cut),
  });

  constructor(rules: Rules) {
    super((x, z) => rules.groundHeight(x, z));
    this._rules = rules;
    this.tracks = new FlightTracks(rules);
  }

  /** Metres over the sea, for what draws the land. */
  readonly groundHeight = (x: number, z: number): number =>
    this._groundHeight(x, z);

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
    return useFlightReplay.getState().sky ?? this._before.sky;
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

  /** The one that a jet has to do with: another that is there, the nearest. */
  otherOf(jet: ShownJet): ShownJet | null {
    let nearest: ShownJet | null = null;
    let least = Infinity;

    for (const who of SEATS) {
      const other = jetOf(this, who);
      const meters = other.position.distanceTo(jet.position);

      if (other === jet || !other.isSeen || meters >= least) continue;

      nearest = other;
      least = meters;
    }

    return nearest;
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

    const moments = readMoments({
      events: header.events,
      side,
      startSeconds,
      endSeconds,
      lost: LOSABLE.filter((who) => this._fallen[who]),
    });
    const flight = {
      opponent,
      jets: jetsOf(opponent, header.rangeHasTargets !== false),
      hasMissiles: moments.some(({ type }) => type === "launch"),
      endSeconds,
      moments,
    };

    this._launches = launchesOf(moments);
    this._kills = lossesOf(moments);
    this.pace = 1;
    this._jet = "own";
    this._owedSeconds = 0;
    this._director.prepare(flight);
    this.tracks.begin(this._frames, side);
    useFlightReplay.setState({ ...AS_OPENED, flight });
    this.seek(0);

    return true;
  }

  close(): void {
    useFlightReplay.setState({ ...AS_OPENED, flight: null, isPlaying: false });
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
    if (this.isHeld) this._take(this._jet);
    this._director.begin();
    this._direct();
    this._listener.onCut();
    this._tellTime();
  }

  /** Goes on by so many seconds from where it is, or back. */
  skip(seconds: number): void {
    this.seek(Math.min(this._seconds, this._endSeconds) + seconds);
  }

  /** Goes on by one recorded frame, or back by one, and waits there. */
  step(frames: 1 | -1): void {
    useFlightReplay.setState({ isPlaying: false });
    if (frames === 1) this._owedSeconds = 1 / FRAMES_A_SECOND;
    else this.skip(-1 / FRAMES_A_SECOND);
  }

  setSpeed(speed: Speed): void {
    useFlightReplay.setState({ speed });
  }

  /** Has a part of it shown over and over, or no more. */
  repeat(section: Section | null): void {
    useFlightReplay.setState({ section });
  }

  /** Follows a jet, which is then no longer the director's choice. */
  follow(jet: Who): void {
    this._dismissDirector();
    this._take(jet);
  }

  /** Follows a missile that is in the air, until a moment after its end. */
  followMissile(id: number): void {
    this._dismissDirector();
    this._takeMissile(id);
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

  /** Has the visitor's hand turn the camera: where it cannot, it goes round. */
  turn(rightPixels: number, downPixels: number): void {
    const { angle } = useFlightReplay.getState();

    if (this.hand?.turn(angle, rightPixels, downPixels) === true) {
      this.film(angle);

      return;
    }

    this.film("orbit");
    this.orbit.turn(rightPixels, downPixels);
  }

  /** @param times Of the distance there is: under 1 it comes nearer */
  zoom(times: number): void {
    const { angle } = useFlightReplay.getState();

    if (this.hand?.zoom(angle, times) === true) {
      this.film(angle);

      return;
    }

    this.film("orbit");
    this.orbit.zoom(times);
  }

  /** Films from an angle, or has the director choose. */
  film(shot: Shot): void {
    if (shot !== "auto") {
      useFlightReplay.setState({ shot, angle: shot });

      return;
    }

    useFlightReplay.setState({ shot });
    this._director.begin();
    this._direct();
  }

  /**
   * Goes on by a frame.
   * @returns The seconds that went by in the flight
   * @hot
   */
  advance(seconds: number): number {
    if (this.tracks.readOn()) this._tellSurveyed();

    const passed = this._stepOf(seconds);

    if (passed === 0) return 0;

    this._seconds += passed;
    if (this._hasEnded) this._flyOn(passed);
    else this._playMoment();
    this._track(passed);
    this._direct();

    this._untilTold -= seconds;
    if (this._untilTold <= 0) this._tellTime();
    if (this._hasEnded) this._stopWhenDone();
    this._repeat();

    return passed;
  }

  /**
   * Tells all that is over the picture of the frame that was placed.
   * @hot
   */
  show(camera: PerspectiveCamera): void {
    for (const overlay of this.overlays) overlay.show(camera, this);
  }

  /** @hot */
  protected _stepOf(seconds: number): number {
    const { isPlaying, speed } = useFlightReplay.getState();
    const { _owedSeconds: owed } = this;

    this._owedSeconds = 0;
    if (!isPlaying) return this._hasEnded ? 0 : owed;

    // Whoever chose a speed has it as they chose it
    const isSlowed = speed === 1 && useFilmOptions.getState().isSlowAtLosses;
    const slow = isSlowed ? paceAmong(this._seconds, this._kills) : 1;

    return seconds * speed * Math.min(this.pace, slow);
  }

  /** From its end, the part that was marked begins again. */
  protected _repeat(): void {
    const { section, isPlaying } = useFlightReplay.getState();

    if (section && isPlaying && this._seconds >= section.untilSeconds) {
      this.seek(section.fromSeconds);
    }
  }

  /** @hot */
  protected _direct(): void {
    const isDirected = useFlightReplay.getState().shot === "auto";

    if (isDirected && !this._hasEnded) this._director.follow(this._seconds);
  }

  /** Does as the director says, as far as what they want is there. */
  protected _shoot({ angle, jet, missile }: Cut): void {
    useFlightReplay.setState({ angle });
    if (missile !== null && this._missiles.has(missile)) {
      this._jet = jet;
      this._takeMissile(missile);
    } else this._take(jetOf(this, jet).isSeen ? jet : "own");
  }

  /** Films on from the angle that there is just now. */
  protected _dismissDirector(): void {
    const { shot, angle } = useFlightReplay.getState();

    if (shot === "auto") this.film(angle === "flyby" ? "chase" : angle);
  }

  protected _take(jet: Who): void {
    this._jet = jet;
    useFlightReplay.setState({ followed: jet, missile: null });
  }

  protected _takeMissile(id: number): void {
    this._tracked.choose(id);
    this._track(0);
    useFlightReplay.setState({ followed: "missile", missile: id });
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
    this._after.read(this._rules, this._index + 1, this._side);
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
    const { _before: before, _after: after, _moment: moment } = this;
    const length = Math.max(after.seconds - before.seconds, 1e-6);
    const since = this._startSeconds + this._seconds - before.seconds;
    const share = Math.min(Math.max(since / length, 0), 1);

    moment.share = share;
    moment.seconds = length;
    glideJet(this.own, before.own, after.own, moment);
    if (isSameJet(before.foe, after.foe)) {
      glideJet(this.foe, before.foe, after.foe, moment);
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
      this._take(this._jet);
    }
  }

  protected _end(): void {
    this._hasEnded = true;
    // The last hit is told after the last picture of it
    this._tellEvents(this._after);
    // It was another one that ended the flight
    if (this._isOnMissile && !this._tracked.hasHit && this._hasFall) {
      this._take(this._fallen.foe ? "foe" : "own");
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

  /** The ways that all flew are known from here on. */
  protected _tellSurveyed(): void {
    useFlightReplay.setState({ isSurveyed: true });
  }

  protected _tellTime(): void {
    this._untilTold = TELLS_EVERY_SECONDS;
    useFlightReplay.setState({
      seconds: Math.min(this._seconds, this._endSeconds),
    });
  }
}
