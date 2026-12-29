import { describeOpponent } from "../menu/flightWords";
import type { FlightReplay } from "../replay/FlightReplay";
import { jetOf } from "../combat/ShownFight";
import type { Who } from "../combat/seats";
import type { Theatre } from "../replay/Theatre";
import {
  type Section,
  type Shot,
  type Speed,
  useFlightReplay,
} from "../replay/useFlightReplay";
import type { ClipRecorder } from "./ClipRecorder";
import { ClipSound } from "./ClipSound";
import type { Size } from "./clipPicture";
import { type ClipPlan, paceAt, planClip, planSection } from "./planClip";
import { isFilming, NO_CLIP, useClip } from "./useClip";

/** Flown before the first frame, for its smoke to be in the air already. */
const LEAD_SECONDS = 1.5;
/** A jet that is lost this near to it is the one that the clip is about. */
const AT_KILL_SECONDS = 0.2;
/** The last picture before a kill that is sure to have its missile. */
const JUST_BEFORE_SECONDS = 0.15;
/** As far as the fastest missile comes in that time, and a little more. */
const KILLS_WITHIN_METERS = 400;
/** What is as good as no choice of the visitor's own. */
const DIRECTED: ReadonlySet<Shot> = new Set(["auto", "chase", "cinematic"]);
const KILL_TITLE = "Splash one";

/** Where the visitor had the replay, to be given back to them. */
type Bookmark = {
  seconds: number;
  speed: Speed;
  shot: Shot;
  section: Section | null;
  jet: Who;
};

type Filming = {
  recorder: ClipRecorder;
  frameSeconds: number;
  sound: ClipSound;
  plan: ClipPlan;
  startSeconds: number;
};

const nameFile = (opponent: string, ending: string): string =>
  `dogfight-${opponent.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}.${ending}`;

/**
 * Makes a video of a moment of a replay. The flight goes on by one frame of the
 * video for each that is drawn, however long that takes: a slow device makes the
 * same clip as a fast one, only later.
 */
export class ClipStudio {
  protected readonly _film: FlightReplay;
  protected _filming: Filming | null = null;
  protected _bookmark: Bookmark | null = null;
  /** Another number since one was cancelled */
  protected _take = 0;
  /** Whether this frame is one of the clip's */
  protected _hasGoneOn = false;
  protected _isWaiting = false;
  protected _closesAfter = false;
  /** What waits for the picture of the next frame */
  protected _keepPhoto: BlobCallback | null = null;

  constructor(film: FlightReplay) {
    this._film = film;
    // A fight that begins closes the replay, and its clip
    useFlightReplay.subscribe(({ flight }, before) => {
      if (before.flight && !flight) this._drop();
    });
  }

  /**
   * Hears what a clip has to have heard of.
   * @returns How to stop
   */
  listenTo(theatre: Pick<Theatre, "listen" | "seatOfSide">): () => void {
    return theatre.listen({
      onEvent: (event) => {
        const { _filming: filming } = this;

        if (this._isRolling) {
          filming?.sound.tell(event, filming.recorder.seconds, (side) =>
            theatre.seatOfSide(side),
          );
        }
      },
      onBoom: (boom) => {
        const { _filming: filming } = this;

        if (this._isRolling) {
          filming?.sound.boom(filming.recorder.seconds, boom);
        }
      },
      onFall: (wreck) => {
        const { _filming: filming } = this;

        if (!filming || !this._isRolling) return;

        const { recorder, sound, plan } = filming;
        const apart = this._film.seconds - (plan.killSeconds ?? -Infinity);

        if (Math.abs(apart) < AT_KILL_SECONDS) sound.blowUp(recorder.seconds);
        else sound.blowUpFar(recorder.seconds, wreck);
      },
    });
  }

  protected get _isRolling(): boolean {
    const { _filming: filming } = this;

    return filming !== null && this._film.seconds >= filming.plan.fromSeconds;
  }

  /**
   * Films the moment that the replay is at, or the kill near to it.
   * @param closesAfter Whether the replay was only opened for the clip
   */
  async begin(size: Size, closesAfter = false): Promise<void> {
    const { _film: film } = this;

    if (!film.isOpen || isFilming()) return;

    this._take += 1;
    this._closesAfter = closesAfter;
    this._keepPlace();

    const { _take: take } = this;

    useFlightReplay.setState({ isPlaying: false });
    useClip.setState({ ...NO_CLIP, stage: "filming" });
    try {
      const { ClipRecorder, FRAME_SECONDS } = await import("./ClipRecorder");
      const recorder = await ClipRecorder.create(size);

      if (take !== this._take) {
        await recorder.cancel();

        return;
      }

      const { section } = useFlightReplay.getState();
      const plan = section
        ? planSection(section, film.kills)
        : planClip(film.seconds, film.endSeconds, film.kills, film.ownKills);

      this._stage(plan);
      this._filming = {
        recorder,
        frameSeconds: FRAME_SECONDS,
        sound: new ClipSound(film),
        plan,
        startSeconds: film.seconds,
      };
    } catch {
      if (take === this._take) this._fail();
    }
  }

  /**
   * How much goes by in the frame that is about to be drawn.
   * @param seconds What went by for the visitor
   * @hot
   */
  stepOf(seconds: number): number {
    if (!isFilming()) return seconds;

    const { _filming: filming } = this;

    this._hasGoneOn = filming !== null && !this._isWaiting;
    if (!filming || this._isWaiting) return 0;

    this._film.pace = paceAt(this._film.seconds, filming.plan);

    return filming.frameSeconds;
  }

  /** Makes a picture of the next frame, without what is over it. */
  photograph(): Promise<File> {
    return new Promise((resolve, reject) => {
      this._keepPhoto = (photo) => {
        const { flight } = useFlightReplay.getState();
        const name = nameFile(flight?.opponent ?? "photo", "png");

        if (photo) resolve(new File([photo], name, { type: "image/png" }));
        else reject(new Error("The picture could not be kept"));
      };
    });
  }

  /** Takes the frame that was drawn, before the browser shows it. */
  take(picture: HTMLCanvasElement): void {
    if (this._keepPhoto) {
      picture.toBlob(this._keepPhoto);
      this._keepPhoto = null;
    }

    const { _filming: filming, _film: film } = this;

    if (!filming || !this._hasGoneOn) return;

    const { recorder, sound, plan, startSeconds } = filming;
    const { seconds } = film;

    this._hasGoneOn = false;
    if (this._isRolling) {
      sound.follow();
      void this._waitFor(recorder.add(picture, this._titleOf(plan)));
    }
    useClip.setState({
      share: Math.min(
        (seconds - startSeconds) / (plan.untilSeconds - startSeconds),
        1,
      ),
    });
    if (seconds >= plan.untilSeconds || !useFlightReplay.getState().isPlaying) {
      void this._finish(filming);
    }
  }

  /** Puts the clip away, made or not, and gives the replay back. */
  close(): void {
    this._drop();
    if (this._closesAfter) this._film.close();
    else this._returnToPlace();
  }

  protected _titleOf({ killSeconds }: ClipPlan): string {
    const { flight } = useFlightReplay.getState();
    const isOver =
      killSeconds !== null &&
      this._film.seconds >= killSeconds &&
      this._film.isWonAt(killSeconds);

    return isOver ? KILL_TITLE : describeOpponent(flight?.opponent ?? "");
  }

  /** Goes to where the clip begins, with the camera on what matters. */
  protected _stage({ fromSeconds, killSeconds }: ClipPlan): void {
    const { _film: film } = this;
    const { shot, section } = useFlightReplay.getState();
    const startSeconds = Math.max(fromSeconds - LEAD_SECONDS, 0);
    // A camera that the visitor has set up themselves is left to them
    const isDirected =
      killSeconds !== null && section === null && DIRECTED.has(shot);
    const missile = isDirected ? this._findKiller(killSeconds) : null;

    film.setSpeed(1);
    film.repeat(null);
    if (isDirected) film.follow(film.leadAt(killSeconds));
    film.seek(startSeconds);
    if (isDirected) film.film("cinematic");
    if (missile !== null && film.missiles.has(missile)) {
      film.followMissile(missile);
      film.film("chase");
    }
    useFlightReplay.setState({ isPlaying: true });
  }

  /** The missile that is about to end somebody's flight, if one is. */
  protected _findKiller(killSeconds: number): number | null {
    const { _film: film } = this;

    film.seek(killSeconds - JUST_BEFORE_SECONDS);

    const victim = jetOf(film, film.victimAt(killSeconds));
    let nearest: number | null = null;
    let meters = KILLS_WITHIN_METERS;

    for (const [id, { follower }] of film.missiles) {
      const apart = follower.position.distanceTo(victim.position);

      if (apart >= meters) continue;

      nearest = id;
      meters = apart;
    }

    return nearest;
  }

  protected async _waitFor(room: Promise<void>): Promise<void> {
    const { _take: take } = this;

    this._isWaiting = true;
    try {
      await room;
    } catch {
      if (take === this._take) this._fail();
    } finally {
      if (take === this._take) this._isWaiting = false;
    }
  }

  protected async _finish({ recorder, sound }: Filming): Promise<void> {
    const { _take: take } = this;
    const { flight } = useFlightReplay.getState();

    this._filming = null;
    this._film.pace = 1;
    useFlightReplay.setState({ isPlaying: false });
    try {
      const video = await recorder.finish(sound);

      if (take !== this._take) return;

      const file = new File(
        [video],
        nameFile(flight?.opponent ?? "clip", "mp4"),
        {
          type: "video/mp4",
        },
      );

      useClip.setState({ stage: "ready", share: 1, file });
    } catch {
      if (take === this._take) this._fail();
    }
  }

  protected _keepPlace(): void {
    const { seconds, speed, shot, section } = useFlightReplay.getState();

    this._bookmark = { seconds, speed, shot, section, jet: this._film.jet };
  }

  protected _returnToPlace(): void {
    const { _film: film, _bookmark: bookmark } = this;

    this._bookmark = null;
    if (!bookmark || !film.isOpen) return;

    film.setSpeed(bookmark.speed);
    film.repeat(bookmark.section);
    film.film(bookmark.shot);
    useFlightReplay.setState({ isPlaying: false });
    film.seek(bookmark.seconds);
    film.follow(bookmark.jet);
  }

  protected _fail(): void {
    this._drop();
    useFlightReplay.setState({ isPlaying: false });
    useClip.setState({ stage: "failed" });
  }

  protected _drop(): void {
    const { _filming: filming } = this;

    this._take += 1;
    this._filming = null;
    this._isWaiting = false;
    this._film.pace = 1;
    useClip.setState(NO_CLIP);
    void filming?.recorder.cancel().catch(() => {
      // It had failed, and there is nothing left of it
    });
  }
}
