import { type Paint, wornPaint } from "@/deck/useLook";
import type { PerspectiveCamera, Vector3 } from "three";
import { isCalm } from "@/scene/isCalm";
import type { Combat } from "../combat/Combat";
import type { Dogfight } from "../combat/Dogfight";
import { jetOf, type ShownFight, type ShownJet } from "../combat/ShownFight";
import type { Falling } from "../combat/Falling";
import { type Fallen, fallenOf, isKill } from "../combat/fallenOf";
import { OTHERS, placeOf, SEATS, seatOf, type Who } from "../combat/seats";
import { Scars } from "../combat/Scars";
import { paintAt, useDogfight } from "../combat/useDogfight";
import { Wreckage } from "../combat/Wreckage";
import { type GroundHeight, type Wreck, wreckOf } from "../combat/wreckOf";
import type { FightEvent, Side, Sky } from "../net/messages";
import { STEP_SECONDS } from "../flight/OwnJet";
import type { Boom } from "../sound/boom";
import type { FlightReplay } from "./FlightReplay";
import { Recording } from "./Recording";
import { Replay } from "./Replay";
import { ReplayCamera } from "./ReplayCamera";
import type { ReplayListener } from "./ReplayedFight";
import { seenFrom } from "./seenFrom";
import { type Angle, useFlightReplay } from "./useFlightReplay";

/** First the end is seen from the seat. */
const STARTS_AFTER_SECONDS = 2.2;
/** Shorter ones show nothing. */
const FEWEST_FRAMES = 45;
/** The debrief is not kept waiting any longer. */
const END_SEEN = { isEndSeen: true };
/** Of the way to the jet drawn in full, how near another one takes its place. */
const TAKES_OVER_SHARE = 0.7;
/** A jet out of sight for longer is lost where nobody saw it. */
const SEEN_BEFORE_SECONDS = 1;

/** How soon the picture has moved for the controls. */
const MAKES_ROOM_SECONDS = 0.18;

/** These have a jet well under the middle, where half of it is not enough. */
const LOW: ReadonlySet<Angle> = new Set(["chase", "cinematic", "tail"]);

/** How far the picture moves up from under the controls of a replay. */
const roomFor = (coveredPixels: number): number => {
  return LOW.has(useFlightReplay.getState().angle)
    ? coveredPixels
    : coveredPixels / 2;
};

/** One of the two jets that are drawn in full from outside. */
export type InFull = "own" | "nearest";

export type TheatreListener = Partial<
  ReplayListener & {
    /** A piece of a jet comes down, on the ground or the sea. */
    onLand: (falling: Falling) => void;
    /** Another jet than before is the nearest */
    onNearest: () => void;
    /** A sonic boom goes by the camera */
    onBoom: (boom: Boom) => void;
  }
>;

/**
 * What the scene shows: the fight that is on, or once a jet was lost, its last
 * seconds again from outside, or a whole flight that the visitor asked for. The
 * scene draws them all the same way.
 */
export class Theatre {
  /** What went by for what is shown, in the frame that is being drawn */
  passedSeconds = 0;
  /** What broke off the jets that are shown */
  readonly wreckage: Wreckage;
  /** What struck them, on their skin */
  readonly scars = new Scars();
  readonly groundHeight: GroundHeight;

  protected readonly _combat: Combat;
  protected readonly _rules: Dogfight["rules"];
  protected readonly _recording = new Recording();
  protected readonly _camera: ReplayCamera;
  protected readonly _replay: Replay;
  protected readonly _film: FlightReplay;
  protected readonly _listener: ReplayListener;
  protected readonly _listeners = new Set<TheatreListener>();
  /** The replay that is on, or null for the fight itself */
  protected _replaying: Replay | FlightReplay | null = null;
  /** What the camera was last told to stay clear of, and in which window */
  protected _room = { width: 0, height: 0, covered: 0 };
  protected _untilReplay = 0;
  /** What went by for the visitor, while a replay is slower or waits */
  protected _handSeconds = 0;
  /** Which of the others is drawn in full */
  protected _nearest: Who = "foe";
  /** Whom the visitor watches, who flies nothing */
  protected _watched: Who | null = null;
  /** How long each jet has been out of sight */
  protected readonly _unseenSeconds = new Map<Who, number>();
  /** How fast time goes by in what is shown: slower in a replay, 0 while it waits */
  pace = 1;

  constructor({
    combat,
    rules,
    film,
  }: Pick<Dogfight, "combat" | "rules" | "film">) {
    this._combat = combat;
    this._rules = rules;
    this._film = film;

    const groundHeight = (x: number, z: number) => rules.groundHeight(x, z);

    this.groundHeight = groundHeight;
    this.wreckage = new Wreckage(groundHeight, (falling) => {
      for (const listener of this._listeners) listener.onLand?.(falling);
    });
    this._camera = new ReplayCamera(groundHeight);
    this._listener = {
      onCut: () => {
        this._camera.cut();
        this._cut();
      },
      onEvent: (event) => this._tell(event),
      onFall: (wreck, who) => {
        this.wreckage.breakUp(who, jetOf(this.shown, who));
        this._tellFall(wreck, who);
      },
    };
    film.hand = this._camera;
    this._replay = new Replay(this._recording, this._listener, groundHeight);
  }

  get isReplaying(): boolean {
    return this._replaying !== null;
  }

  /** Whether the picture is not from the visitor's seat. */
  get isOutside(): boolean {
    return (
      this.isReplaying || this._combat.ridden !== null || this.isSpectating
    );
  }

  /** Whether the visitor is lost, and watches the others. Not behind a menu. */
  get isSpectating(): boolean {
    return (
      !this.isReplaying &&
      this._combat.isOut &&
      !useDogfight.getState().isPaused
    );
  }

  /** The sky over what is shown. */
  get sky(): Sky {
    return this._isFilm ? this._film.sky : this._combat.sky;
  }

  /** What the wind there is worked out from, or null for still air. */
  get windSeed(): number | null {
    return this._isFilm ? this._film.windSeed : this._combat.windSeed;
  }

  /** The time in that fight, which its lightning goes by. */
  get skySeconds(): number {
    if (this._isFilm) return this._film.skySeconds;

    return (this._combat.view?.step ?? 0) * STEP_SECONDS;
  }

  protected get _isFilm(): boolean {
    return this._replaying === this._film;
  }

  get shown(): ShownFight {
    return this._replaying ?? this._combat.shown;
  }

  /** What the picture is about, for what is far from it to be drawn simply. */
  get middle(): Vector3 {
    return this._isFilm ? this._film.subject.position : this.shown.own.position;
  }

  /** The seat of a jet that is drawn in full. */
  seatOf(inFull: InFull): Who {
    return inFull === "own" ? "own" : this._nearest;
  }

  /**
   * How the jet in a seat is painted: in a whole flight, as it was back then.
   * @hot
   */
  paintOf(who: Who): Paint {
    if (this._isFilm) return this._film.paintOf(who);

    const { side, spectator } = this._combat;
    const isWatched = useDogfight.getState().watching !== null;
    const seat = this.isReplaying ? who : spectator.seatNow(who);

    if (seat === "own" && !isWatched) return wornPaint();

    return paintAt(placeOf(seat, side));
  }

  /** @hot */
  jetOf(inFull: InFull): ShownJet {
    return jetOf(this.shown, this.seatOf(inFull));
  }

  /**
   * The seat of a side, as the events of what is shown name it. Those of a
   * replay are told as if it was flown on the side of the last fight.
   */
  seatOfSide(side: Side): Who {
    return this.isReplaying
      ? seatOf(side, this._combat.side)
      : this._combat.seatOf(side);
  }

  /**
   * Tells of all that happens in what is shown, be it now or in a replay.
   * @returns How to stop
   */
  listen(listener: TheatreListener): () => void {
    this._listeners.add(listener);

    return () => this._listeners.delete(listener);
  }

  /** The camera is what hears it, so who has the camera tells of it. */
  tellBoom(boom: Boom): void {
    for (const listener of this._listeners) listener.onBoom?.(boom);
  }

  /**
   * Records from now on.
   * @returns How to stop
   */
  connect(): () => void {
    const stops = [
      this._combat.onEvent((event) => {
        this._recording.tell(event);
        this._tell(event);
      }),
      useDogfight.subscribe(({ stage, result }, before) => {
        if (stage === "fight" && before.stage !== "fight") {
          this._recording.clear();
          this.wreckage.clear();
          this.scars.clear();
        }
        if (result !== before.result) {
          this._untilReplay = STARTS_AFTER_SECONDS;
          // Among many each is told of as it is lost
          if (result && !this._combat.isAmongMany) {
            this._lose(fallenOf(result));
          }
        }
      }),
      this._film.listen({
        ...this._listener,
        onEvent: (event) =>
          this._tell(seenFrom(event, this._film.side, this._combat.side)),
        onTurn: () => this._camera.cut(),
      }),
      useFlightReplay.subscribe(({ followed, missile, angle }, before) => {
        const isAsBefore =
          followed === before.followed &&
          missile === before.missile &&
          angle === before.angle;

        if (!isAsBefore) this._camera.cut();
      }),
    ];

    return () => {
      for (const stop of stops) stop();
      this.scars.free();
    };
  }

  /**
   * Goes on by a frame.
   * @returns The seconds that went by for what is shown
   * @hot
   */
  advance(camera: PerspectiveCamera, seconds: number): number {
    this._handSeconds = seconds;
    this.passedSeconds = this._advance(camera, seconds);
    for (const who of SEATS) this._follow(who, this.passedSeconds);
    this._findNearest();
    this.wreckage.advance(this.shown, this.passedSeconds);
    this.scars.advance(this.shown, this.passedSeconds);

    return this.passedSeconds;
  }

  /** @hot */
  protected _advance(camera: PerspectiveCamera, seconds: number): number {
    const { _combat: combat } = this;
    const { stage } = useDogfight.getState();

    if (stage === "fight") {
      this._leave(camera);
      combat.advance(seconds);
      this._mindWatched();
      // Only the end of a fight between two is shown again
      if (combat.view?.phase === "live" && !combat.isAmongMany) {
        this._recording.add(combat.shown, seconds);
      }

      return seconds;
    }
    if (this._film.isOpen) {
      return this._showFilm(camera, seconds);
    }
    if (stage === "debrief" && this._isDue(seconds)) {
      if (this._replaying !== this._replay) this._enter(camera);

      return this._replay.advance(seconds);
    }
    if (stage === "debrief" && this._isEndOver()) {
      useDogfight.setState(END_SEEN);
    }

    this._leave(camera);
    combat.coast(seconds);

    return seconds;
  }

  /**
   * Another jet in the visitor's seat is a cut: no trail leads from one to the other.
   * @hot
   */
  protected _mindWatched(): void {
    const { watched } = this._combat.spectator;

    if (watched === this._watched) return;

    this._watched = watched;
    this._cut();
  }

  /** @hot */
  place(camera: PerspectiveCamera, seconds: number): void {
    const { _replaying: replaying, _film: film } = this;

    if (!replaying) return;

    this._camera.place(camera, replaying, seconds, this._handSeconds);
    if (replaying === film) film.show(camera);
  }

  /** @hot */
  protected _showFilm(camera: PerspectiveCamera, seconds: number): number {
    if (this._replaying !== this._film) {
      this._leave(camera);
      this._replaying = this._film;
      this._listener.onCut();
      this._room.width = 0;
    }
    this._followRoom(camera);

    return this._film.advance(seconds);
  }

  /**
   * A flight lasts long enough for a phone to be turned meanwhile, and its
   * controls come and go: the picture makes room for them by and by.
   * @hot
   */
  protected _followRoom(camera: PerspectiveCamera): void {
    const { _room: room } = this;
    const { frame } = this._film;

    if (frame) {
      this._camera.frame(camera, frame);
      // The next one without it is made anew
      room.width = 0;

      return;
    }

    const wanted = roomFor(this._film.coveredPixels);
    const isSameWindow =
      room.width === innerWidth && room.height === innerHeight;

    if (isSameWindow && room.covered === wanted) return;

    const isNear = Math.abs(wanted - room.covered) < 1;
    const share = 1 - Math.exp(-this._handSeconds / MAKES_ROOM_SECONDS);

    if (!isSameWindow || isNear) room.covered = wanted;
    else room.covered += (wanted - room.covered) * share;
    room.width = innerWidth;
    room.height = innerHeight;
    this._camera.makeRoom(camera, 0, -room.covered);
  }

  protected _tell(event: FightEvent): void {
    if (event.type === "hit") {
      this.scars.strike(this.seatOfSide(event.on), event);
    }
    for (const listener of this._listeners) listener.onEvent?.(event);
    if (event.type === "targetDowned") this._loseFoe();
    if (event.type === "downed") this._loseOne(this.seatOfSide(event.side));
  }

  protected _tellFall(wreck: Wreck, who: Who): void {
    for (const listener of this._listeners) listener.onFall?.(wreck, who);
  }

  /** Someone is lost in the fight itself. */
  protected _lose({ own, foe }: Fallen): void {
    // Its pilot is still in the seat: no piece of it may fly by the camera
    if (own) this._tellFall(this._combat.own, "own");
    if (foe) this._loseFoe();
  }

  /** The other jet blows up where it was last shown, if it ever was. */
  protected _loseFoe(): void {
    const { foe } = this.shown;

    if (foe.position.lengthSq() === 0) return;

    this.wreckage.breakUp("foe", foe);
    this._tellFall(wreckOf(foe, this.groundHeight), "foe");
  }

  /** One is lost, and the others go on. */
  protected _loseOne(who: Who): void {
    const jet = jetOf(this.shown, who);

    if ((this._unseenSeconds.get(who) ?? 0) > SEEN_BEFORE_SECONDS) return;

    this.wreckage.breakUp(who, jet);
    this._tellFall(wreckOf(jet, this.groundHeight), who);
  }

  /** @hot */
  protected _follow(who: Who, seconds: number): void {
    const jet = jetOf(this.shown, who);

    if (jet.isSeen) {
      this._unseenSeconds.set(who, 0);
      this._rules.feelAir(jet, this, jet.position);
    } else {
      this._unseenSeconds.set(
        who,
        (this._unseenSeconds.get(who) ?? Infinity) + seconds,
      );
    }
  }

  /**
   * Has the nearest jet be drawn in full. Two that are as near as each other do
   * not take turns.
   * @hot
   */
  protected _findNearest(): void {
    const { shown, middle: position } = this;
    const now = jetOf(shown, this._nearest);
    let nearest = this._nearest;
    let least = now.isSeen
      ? now.position.distanceTo(position) * TAKES_OVER_SHARE
      : Infinity;

    for (const who of OTHERS) {
      const jet = jetOf(shown, who);
      const meters = jet.position.distanceTo(position);

      if (who === this._nearest || !jet.isSeen || meters >= least) continue;

      nearest = who;
      least = meters;
    }
    if (nearest === this._nearest) return;

    this._nearest = nearest;
    for (const listener of this._listeners) listener.onNearest?.();
  }

  protected _cut(): void {
    this.wreckage.clear();
    this.scars.clear();
    for (const listener of this._listeners) listener.onCut?.();
  }

  /** @hot */
  protected _isDue(seconds: number): boolean {
    this._untilReplay -= seconds;
    if (useDogfight.getState().isEndSeen) return false;
    if (this._replaying === this._replay) return !this._replay.isOver;

    return this._untilReplay <= 0 && this._hasReplay();
  }

  /** @hot */
  protected _hasReplay(): boolean {
    const { result } = useDogfight.getState();

    return (
      this._recording.length >= FEWEST_FRAMES &&
      result !== null &&
      !this._combat.isAmongMany &&
      isKill(result) &&
      !isCalm()
    );
  }

  /**
   * Whether there is no more to see: it was shown again, or will not be.
   * @hot
   */
  protected _isEndOver(): boolean {
    const { isEndSeen } = useDogfight.getState();

    if (isEndSeen) return false;

    return (
      this._replaying === this._replay ||
      this._untilReplay <= 0 ||
      !this._hasReplay()
    );
  }

  protected _enter(camera: PerspectiveCamera): void {
    this._leave(camera);
    this._replaying = this._replay;
    this._camera.makeRoom(camera, 0, 0);
    this._replay.start(fallenOf(useDogfight.getState().result!));
    useDogfight.setState({ isReplaying: true });
  }

  protected _leave(camera: PerspectiveCamera): void {
    if (!this._replaying) return;

    this._replaying = null;
    this._camera.leave(camera);
    this._cut();
    useDogfight.setState({ isReplaying: false });
  }
}
