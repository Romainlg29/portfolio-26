import type { PerspectiveCamera } from "three";
import { isCalm } from "@/scene/isCalm";
import type { Combat } from "../combat/Combat";
import type { Dogfight } from "../combat/Dogfight";
import type { ShownFight } from "../combat/ShownFight";
import { fallenOf, isKill } from "../combat/fallenOf";
import { useDogfight } from "../combat/useDogfight";
import type { FightEvent } from "../net/messages";
import { isInVr } from "../vr/useVr";
import type { FlightReplay } from "./FlightReplay";
import { Recording } from "./Recording";
import { Replay } from "./Replay";
import { ReplayCamera } from "./ReplayCamera";
import type { ReplayListener } from "./ReplayedFight";
import { seenFrom } from "./seenFrom";
import { useFlightReplay } from "./useFlightReplay";

/** First the end is seen from the seat. */
const STARTS_AFTER_SECONDS = 2.2;
/** Shorter ones show nothing. */
const FEWEST_FRAMES = 45;
/** The debrief is not kept waiting any longer. */
const END_SEEN = { isEndSeen: true };

/** Who falls in the fight itself is told by its result. */
export type TheatreListener = Partial<ReplayListener>;

/**
 * What the scene shows: the fight that is on, or once a jet was lost, its last
 * seconds again from outside, or a whole flight that the visitor asked for. The
 * scene draws them all the same way.
 */
export class Theatre {
  /** What went by for what is shown, in the frame that is being drawn */
  passedSeconds = 0;

  protected readonly _combat: Combat;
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
  /** How fast time goes by in what is shown: slower in a replay, 0 while it waits */
  pace = 1;

  constructor({
    combat,
    rules,
    film,
  }: Pick<Dogfight, "combat" | "rules" | "film">) {
    this._combat = combat;
    this._film = film;

    const groundHeight = (x: number, z: number) => rules.groundHeight(x, z);

    this._camera = new ReplayCamera(groundHeight);
    this._listener = {
      onCut: () => {
        this._camera.cut();
        this._cut();
      },
      onEvent: (event) => this._tell(event),
      onFall: (wreck) => {
        for (const listener of this._listeners) listener.onFall?.(wreck);
      },
    };
    this._replay = new Replay(this._recording, this._listener, groundHeight);
  }

  get isReplaying(): boolean {
    return this._replaying !== null;
  }

  /** Whether the picture is not from the visitor's seat. */
  get isOutside(): boolean {
    return this.isReplaying || this._combat.missileWatch.watched !== null;
  }

  get shown(): ShownFight {
    return this._replaying ?? this._combat.shown;
  }

  /**
   * Tells of all that happens in what is shown, be it now or in a replay.
   * @returns How to stop
   */
  listen(listener: TheatreListener): () => void {
    this._listeners.add(listener);

    return () => this._listeners.delete(listener);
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
        }
        if (result !== before.result) {
          this._untilReplay = STARTS_AFTER_SECONDS;
        }
      }),
      this._film.listen({
        ...this._listener,
        onEvent: (event) =>
          this._tell(seenFrom(event, this._film.side, this._combat.side)),
      }),
      useFlightReplay.subscribe(({ followed, missile, shot }, before) => {
        const isAsBefore =
          followed === before.followed &&
          missile === before.missile &&
          shot === before.shot;

        if (!isAsBefore) this._camera.cut();
      }),
    ];

    return () => {
      for (const stop of stops) stop();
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

    return this.passedSeconds;
  }

  /** @hot */
  protected _advance(camera: PerspectiveCamera, seconds: number): number {
    const { _combat: combat } = this;
    const { stage } = useDogfight.getState();

    if (stage === "fight") {
      this._leave(camera);
      combat.advance(seconds);
      if (combat.view?.phase === "live") {
        this._recording.add(combat.shown, seconds);
      }

      return seconds;
    }
    if (this._film.isOpen) {
      // As the end of a fight, it is nothing to see from within a headset
      if (isInVr()) this._film.close();
      else return this._showFilm(camera, seconds);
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

  /** @hot */
  place(camera: PerspectiveCamera, seconds: number): void {
    const { _replaying: replaying, _film: film } = this;

    if (!replaying) return;

    this._camera.place(camera, replaying, seconds, this._handSeconds);
    if (replaying === film) film.labels.place(camera, film);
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
   * A flight lasts long enough for a phone to be turned meanwhile.
   * @hot
   */
  protected _followRoom(camera: PerspectiveCamera): void {
    const { _room: room } = this;
    const { coveredPixels } = this._film;
    const isAsBefore =
      room.width === innerWidth &&
      room.height === innerHeight &&
      room.covered === coveredPixels;

    if (isAsBefore) return;

    room.width = innerWidth;
    room.height = innerHeight;
    room.covered = coveredPixels;
    // From behind, a jet is well under the middle: half of it is not enough
    this._camera.makeRoom(camera, 0, -coveredPixels);
  }

  protected _tell(event: FightEvent): void {
    for (const listener of this._listeners) listener.onEvent?.(event);
  }

  protected _cut(): void {
    for (const listener of this._listeners) listener.onCut?.();
  }

  /** @hot */
  protected _isDue(seconds: number): boolean {
    this._untilReplay -= seconds;
    // Seen from a camera that flies about, it would make a headset's wearer sick
    if (isInVr() || useDogfight.getState().isEndSeen) return false;
    if (this._replaying === this._replay) return !this._replay.isOver;

    return this._untilReplay <= 0 && this._hasReplay();
  }

  /** @hot */
  protected _hasReplay(): boolean {
    const { result } = useDogfight.getState();

    return (
      this._recording.length >= FEWEST_FRAMES &&
      result !== null &&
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
