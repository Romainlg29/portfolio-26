import type { PerspectiveCamera } from "three";
import type { Paint } from "@/deck/useLook";
import { seatOf, SEATS, type Who } from "../combat/seats";
import type { Rules } from "../flight/Rules";
import type { Frame } from "../clips/clipPicture";
import { readHeader } from "../flights/readHeader";
import { Director } from "./Director";
import type { Cut } from "./directFlight";
import type { FlightFrame } from "./FlightFrame";
import { type FlightMoment, lossesOf, readMoments } from "./flightMoments";
import { FlightTracks } from "./FlightTracks";
import { FollowedFlight } from "./FollowedFlight";
import { Orbit } from "./Orbit";
import { FRAMES_A_SECOND } from "./RecordedFlight";
import type { ReplayCamera } from "./ReplayCamera";
import { AFTERMATH_SECONDS, type ReplayListener } from "./ReplayedFight";
import { type Flown, type Loss, paintsOf, rosterOf, teamsOf } from "./roster";
import { paceAmong, paceRound } from "./slowMotion";
import {
  AS_OPENED,
  type Section,
  type Shot,
  type Speed,
  useFlightReplay,
} from "./useFlightReplay";
import { useFilmOptions } from "./useFilmOptions";

/** How often the controls are told where it is. */
const TELLS_EVERY_SECONDS = 1 / 8;
/** A missile is then ahead of its jet, and the camera behind it not inside of that. */
const AFTER_LAUNCH_SECONDS = 0.8;
/** Lost this short before the end, it burns on after it. */
const LOST_AT_END_SECONDS = 1;
/** How much of that is worth a clip. */
const BURNS_SECONDS = 5;

/** Who can be lost as a flight between two ends. */
const LOSABLE = ["own", "foe"] as const;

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

/** The cameras that a hand can turn in place, and zoom. */
export type FilmHand = Pick<ReplayCamera, "turn" | "zoom" | "flown">;

/** Is told of each frame of a flight that is shown again, once it is placed. */
export type Overlay = {
  show: (camera: PerspectiveCamera, film: FlightReplay) => void;
};

/** Shows a whole flight again from its recording, as its controls have it. */
export class FlightReplay extends FollowedFlight {
  /** How much of the picture its controls are over, from below */
  coveredPixels = 0;
  /** How fast a clip has it go by, in place of what is slow by itself */
  pace: number | null = null;
  /** Where in the window a clip has its picture, if one is made */
  frame: Frame | null = null;
  /** Goes on from the end of what is marked, in place of its start */
  onRepeat: (() => void) | null = null;
  readonly orbit = new Orbit();
  /** What is told of over the picture, for each frame of it */
  readonly overlays = new Set<Overlay>();
  readonly tracks: FlightTracks;
  /** The camera that films it, for a hand to turn */
  hand: FilmHand | null = null;

  protected _listener: FilmListener = silent;
  protected _untilTold = 0;
  protected _paints: ReadonlyMap<Who, Paint> = new Map();
  /** What a step goes on by while it waits */
  protected _owedSeconds = 0;
  protected readonly _director = new Director({
    film: (cut) => this._shoot(cut),
  });

  constructor(rules: Rules) {
    super(rules);
    this.tracks = new FlightTracks(rules);
  }

  /** Metres over the sea, for what draws the land. */
  readonly groundHeight = (x: number, z: number): number =>
    this._groundHeight(x, z);

  get isOpen(): boolean {
    return useFlightReplay.getState().flight !== null;
  }

  /**
   * How a jet was painted when it was flown.
   * @hot
   */
  paintOf(who: Who): Paint {
    return this._paints.get(who) ?? "grey";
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
  open(file: Uint8Array, flown: Flown): boolean {
    const { side, opponent, pilot } = flown;
    const header = readHeader(file);
    const isAmongMany = header !== null && header.teams.length > 0;

    this.close();
    if (!header || !this._load(file, side, isAmongMany)) return false;

    const { _startSeconds: startSeconds, _endSeconds: endSeconds } = this;
    const { events } = header;
    const lost = LOSABLE.filter((who) => this._fallen[who]);
    const moments = readMoments({
      events,
      side,
      startSeconds,
      endSeconds,
      lost,
    });
    const flight = {
      opponent,
      pilot,
      jets: rosterOf(header, flown),
      hasMissiles: moments.some(({ type }) => type === "launch"),
      endSeconds,
      moments,
    };

    this._isAmongMany = isAmongMany;
    this._paints = paintsOf(flown);
    this._castFor(flight.jets, moments);
    this._cast.open(teamsOf(header, side), this._findLosses(moments));
    this.pace = null;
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
    this._bodies.clear();
    this._readFrom(this._indexAt(this._seconds));
    // Of one that is lost by now there is only where it was
    this.own.copy(this._before.own);
    this._showMoment();
    this._tellAirborne();
    this._track(0);
    this._cast.recast(this._seconds);
    // Before it was launched, or after it ended, there is nothing to wait for
    if (this.isHeld) this._comeBack();
    this._director.begin();
    this._direct();
    this._tellFollowed();
    this._lookAtLoss();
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

  /** Follows a jet, and among many another one once that is lost. */
  follow(jet: Who): void {
    this._dismissDirector();
    this._take(jet);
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
    const others = useFlightReplay
      .getState()
      .airborne.filter((id) => id !== trackedMissile);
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

    this._goOn(passed);
    this._tellAirborne();
    this._direct();
    this._tellFollowed();
    this._lookAtLoss();

    this._untilTold -= seconds;
    if (this._untilTold <= 0) this._tellTime();
    // What is marked until the end begins again there
    this._repeat();
    if (this._hasEnded) this._stopWhenDone();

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
  protected _goOn(seconds: number): void {
    this._seconds += seconds;
    if (this._hasEnded) this._flyOn(seconds);
    else {
      this._playMoment();
      // As its pieces do, which fall all of the frame that it was lost in
      this._sink(seconds);
    }
    this._track(seconds);
    if (!this._hasEnded) this._cast.advance(this._seconds);
  }

  /** @hot */
  protected _stepOf(seconds: number): number {
    const { isPlaying, speed } = useFlightReplay.getState();
    const { _owedSeconds: owed } = this;

    this._owedSeconds = 0;
    if (!isPlaying) return this._hasEnded ? 0 : owed;

    if (this.pace !== null) return seconds * speed * this.pace;

    // Whoever chose a speed has it as they chose it
    const isSlowed = speed === 1 && useFilmOptions.getState().isSlowAtLosses;
    const slow = isSlowed ? this._paceAtLoss() : 1;

    return seconds * speed * slow;
  }

  /**
   * Among many only what the camera is on is worth to be slow for.
   * @hot
   */
  protected _paceAtLoss(): number {
    if (!this._isAmongMany) return paceAmong(this._seconds, this._kills);

    return this._loss ? paceRound(this._seconds - this._loss.seconds) : 1;
  }

  /** From its end, the part that was marked begins again. */
  protected _repeat(): void {
    const { section, isPlaying } = useFlightReplay.getState();

    if (section && isPlaying && this._seconds >= section.untilSeconds) {
      if (this.onRepeat) this.onRepeat();
      else this.seek(section.fromSeconds);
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
    if (this._seat(jet).isSeen) this._cast.choose(jet, this._seconds);
    if (missile !== null && this._missiles.has(missile)) {
      this._takeMissile(missile);
    } else this._comeBack();
  }

  /** Films on from the angle that there is just now. */
  protected _dismissDirector(): void {
    const { shot, angle } = useFlightReplay.getState();

    if (shot === "auto") this.film(angle === "flyby" ? "chase" : angle);
  }

  protected _take(jet: Who): void {
    this._cast.choose(jet, this._seconds);
    this._comeBack();
    this._lookAtLoss();
  }

  protected _takeMissile(id: number): void {
    this._tracked.choose(id);
    this._cast.chooseLauncher(
      this._launches.find(({ missile }) => missile === id)?.by ?? "foe",
    );
    this._track(0);
    useFlightReplay.setState({ followed: "missile", missile: id });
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

    const loss = this._cast.lossAt(this._seconds, this._hasEnded);
    // After a jump to behind it, nothing of them is in the air
    const isThere =
      loss !== null &&
      (this._seat(loss.who).isSeen || this._bodies.has(loss.who));

    this._loss = isThere ? loss : null;

    const isBack = before !== null && this._loss !== before;

    if (isBack && useFlightReplay.getState().angle === "cinematic") {
      this._listener.onTurn();
    }
  }

  /** Until when there is something to see: a jet that is lost at the end burns on. */
  get lastSeconds(): number {
    return this._endSeconds + (this._hasFall ? BURNS_SECONDS : 0);
  }

  protected get _hasFall(): boolean {
    const lastSeconds = this._cast.losses.at(-1)?.seconds ?? -Infinity;

    return lastSeconds > this._endSeconds - LOST_AT_END_SECONDS;
  }

  /** Between two the end tells of it, and among many each loss is written down. */
  protected _findLosses(moments: readonly FlightMoment[]): readonly Loss[] {
    const { own, foe } = this._fallen;

    if (this._isAmongMany) return lossesOf(moments);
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
