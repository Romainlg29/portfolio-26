import type { PerspectiveCamera } from "three";
import { isCalm } from "@/scene/isCalm";
import type { Combat } from "../combat/Combat";
import type { Dogfight } from "../combat/Dogfight";
import type { ShownFight } from "../combat/ShownFight";
import { fallenOf, isKill } from "../combat/fallenOf";
import { useDogfight } from "../combat/useDogfight";
import type { FightEvent } from "../net/messages";
import { isInVr } from "../vr/useVr";
import { Recording } from "./Recording";
import { Replay, type ReplayListener } from "./Replay";
import { ReplayCamera } from "./ReplayCamera";

/** First the end is seen from the seat. */
const STARTS_AFTER_SECONDS = 2.2;
/** Shorter ones show nothing. */
const FEWEST_FRAMES = 45;

/** Who falls in the fight itself is told by its result. */
export type TheatreListener = Pick<ReplayListener, "onCut" | "onEvent"> &
  Partial<ReplayListener>;

/** How far the debrief moves the middle of what is left of the picture. */
const readRoom = (): { right: number; down: number } => {
  const panel = document.querySelector(".debrief")?.getBoundingClientRect();

  if (!panel) return { right: 0, down: 0 };

  // A sheet from the lower edge, or a panel at the left
  return panel.width >= innerWidth
    ? { right: 0, down: -(innerHeight - panel.top) / 2 }
    : { right: panel.right / 2, down: 0 };
};

/**
 * What the scene shows: the fight that is on, or once a jet was lost, its last
 * seconds again from outside. The scene draws both the same way.
 */
export class Theatre {
  /** What went by for what is shown, in the frame that is being drawn */
  passedSeconds = 0;

  protected readonly _combat: Combat;
  protected readonly _recording = new Recording();
  protected readonly _camera: ReplayCamera;
  protected readonly _replay: Replay;
  protected readonly _listeners = new Set<TheatreListener>();
  protected _isReplaying = false;
  protected _untilReplay = 0;
  /** How fast time goes by in what is shown: slower in a replay, 0 while it waits */
  pace = 1;

  constructor({ combat, rules }: Pick<Dogfight, "combat" | "rules">) {
    this._combat = combat;

    const groundHeight = (x: number, z: number) => rules.groundHeight(x, z);

    this._camera = new ReplayCamera(groundHeight);
    this._replay = new Replay(
      this._recording,
      {
        onCut: () => {
          this._camera.cut();
          for (const listener of this._listeners) listener.onCut();
        },
        onEvent: (event) => this._tell(event),
        onFall: (wreck) => {
          for (const listener of this._listeners) listener.onFall?.(wreck);
        },
      },
      groundHeight,
    );
  }

  get isReplaying(): boolean {
    return this._isReplaying;
  }

  get shown(): ShownFight {
    return this._isReplaying ? this._replay : this._combat.shown;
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
    if (stage === "debrief" && this._isDue(seconds)) {
      if (!this._isReplaying) this._enter(camera);

      return this._replay.advance(seconds);
    }

    this._leave(camera);
    combat.coast(seconds);

    return seconds;
  }

  /** @hot */
  place(camera: PerspectiveCamera, seconds: number): void {
    this._camera.place(camera, this._replay, seconds);
  }

  protected _tell(event: FightEvent): void {
    for (const listener of this._listeners) listener.onEvent(event);
  }

  /** @hot */
  protected _isDue(seconds: number): boolean {
    this._untilReplay -= seconds;
    // Seen from a camera that flies about, it would make a headset's wearer sick
    if (isInVr()) return false;
    if (this._isReplaying) return true;
    if (this._untilReplay > 0 || this._recording.length < FEWEST_FRAMES) {
      return false;
    }

    const { result } = useDogfight.getState();

    return result !== null && isKill(result) && !isCalm();
  }

  protected _enter(camera: PerspectiveCamera): void {
    const { right, down } = readRoom();

    this._isReplaying = true;
    this._camera.makeRoom(camera, right, down);
    this._replay.start(fallenOf(useDogfight.getState().result!));
    useDogfight.setState({ isReplaying: true });
  }

  protected _leave(camera: PerspectiveCamera): void {
    if (!this._isReplaying) return;

    this._isReplaying = false;
    this._camera.leave(camera);
    for (const listener of this._listeners) listener.onCut();
    useDogfight.setState({ isReplaying: false });
  }
}
