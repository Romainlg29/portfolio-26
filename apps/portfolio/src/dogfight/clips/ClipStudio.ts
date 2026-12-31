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
import { ClipCamera } from "./ClipCamera";
import {
  type ClipEdit,
  type ClipShot,
  type ClipView,
  lengthOf,
  paceAt,
  withLength,
} from "./clipEdit";
import { fitFrame, type Size, windowSize } from "./clipPicture";
import { captionOf } from "./clipWords";
import { type ClipPlan, planClip, planSection } from "./planClip";
import { NO_CLIP, useClip } from "./useClip";
import { useClipStyle } from "./useClipStyle";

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
  size: Size;
  edit: ClipEdit;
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
  protected readonly _camera: ClipCamera;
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
    this._camera = new ClipCamera(film);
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

        const { recorder, sound, edit } = filming;
        const isTold = edit.kills.some(
          (kill) => Math.abs(this._film.seconds - kill) < AT_KILL_SECONDS,
        );

        if (isTold) sound.blowUp(recorder.seconds);
        else sound.blowUpFar(recorder.seconds, wreck);
      },
    });
  }

  protected get _isRolling(): boolean {
    const { _filming: filming } = this;

    return filming !== null && this._film.seconds >= filming.edit.fromSeconds;
  }

  /**
   * Has the moment that the replay is at, or the kill near to it, be edited.
   * @param closesAfter Whether the replay was only opened for the clip
   */
  open(closesAfter = false): void {
    const { _film: film } = this;

    if (!film.isOpen || useClip.getState().stage !== null) return;

    // Looking for the missile moves it
    this._keepPlace();

    const { section, flight, shot } = useFlightReplay.getState();
    const plan = section
      ? planSection(section, film.kills)
      : planClip(film.seconds, film.endSeconds, film.kills, film.ownKills);
    const { killSeconds } = plan;
    const view = this._viewFor(plan, section === null && DIRECTED.has(shot));
    const told = film.ownKills.length > 0 ? film.ownKills : film.kills;

    this._closesAfter = closesAfter;
    this._show({
      fromSeconds: plan.fromSeconds,
      untilSeconds: Math.min(plan.untilSeconds, film.lastSeconds),
      cuts: [{ ...view, seconds: 0 }],
      kills:
        killSeconds === null || told.includes(killSeconds)
          ? told
          : [...told, killSeconds],
      title: describeOpponent(flight?.opponent ?? ""),
    });
  }

  /** Has it be about another kill, as long as it is now. */
  choose(killSeconds: number): void {
    const { _film: film } = this;
    const { edit } = useClip.getState();

    if (!edit) return;

    const { motion } = useClipStyle.getState();
    const plan = planClip(killSeconds, film.endSeconds, [killSeconds]);
    const { fromSeconds, untilSeconds } = plan;
    const view = this._viewFor(plan, true);

    this._show(
      withLength(
        {
          ...edit,
          fromSeconds,
          untilSeconds: Math.min(untilSeconds, film.lastSeconds),
          cuts: [{ ...view, seconds: 0 }],
        },
        motion,
        lengthOf(edit, motion),
        film.lastSeconds,
      ),
    );
  }

  /** Has the clip be another one from now on. */
  change(edit: ClipEdit): void {
    const { fromSeconds, untilSeconds } = edit;

    useClip.setState({ edit });
    this._film.repeat({ fromSeconds, untilSeconds });
  }

  /** Goes back to what was filmed, or was about to be, to change it. */
  reopen(): void {
    const { edit } = useClip.getState();

    this._stopFilming();
    if (edit && this._film.isOpen) this._show(edit);
    else this.close();
  }

  /** Makes the video of what was edited. */
  async film(size: Size): Promise<void> {
    const { _film: film } = this;
    const { edit, stage } = useClip.getState();

    if (!film.isOpen || !edit || stage !== "editing") return;

    this._take += 1;

    const { _take: take } = this;

    useFlightReplay.setState({ isPlaying: false });
    useClip.setState({ stage: "filming", share: 0, file: null });
    try {
      const { ClipRecorder, FRAME_SECONDS } = await import("./ClipRecorder");
      const recorder = await ClipRecorder.create(
        size,
        useClipStyle.getState().hasSound,
      );

      if (take !== this._take) {
        await recorder.cancel();

        return;
      }

      film.repeat(null);
      film.seek(Math.max(edit.fromSeconds - LEAD_SECONDS, 0));
      this._camera.begin();
      this._filming = {
        recorder,
        frameSeconds: FRAME_SECONDS,
        sound: new ClipSound(film),
        size,
        edit,
        startSeconds: film.seconds,
      };
      useFlightReplay.setState({ isPlaying: true });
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
    const { stage, edit } = useClip.getState();

    if (stage === "editing" && edit) {
      this._direct(edit);

      return seconds;
    }
    if (stage !== "filming") return seconds;

    const { _filming: filming } = this;

    this._hasGoneOn = filming !== null && !this._isWaiting;
    if (!filming || this._isWaiting) return 0;

    // The window can be another one by now: a phone was turned
    this._film.frame = fitFrame(windowSize(), filming.size);
    this._direct(filming.edit);

    return filming.frameSeconds;
  }

  /** @hot */
  protected _direct({ cuts, kills }: ClipEdit): void {
    const { _film: film } = this;

    film.pace = paceAt(film.seconds, kills, useClipStyle.getState().motion);
    this._camera.follow(cuts);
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

    const { edit, sound, startSeconds } = filming;
    const { seconds } = film;

    this._hasGoneOn = false;
    if (this._isRolling) {
      sound.follow();
      void this._waitFor(this._write(picture, filming));
    }
    useClip.setState({
      share: Math.min(
        (seconds - startSeconds) / (edit.untilSeconds - startSeconds),
        1,
      ),
    });
    if (seconds >= edit.untilSeconds || !useFlightReplay.getState().isPlaying) {
      void this._finish(filming);
    }
  }

  /** Puts the clip away, made or not, and gives the replay back. */
  close(): void {
    this._drop();
    if (this._closesAfter) this._film.close();
    else this._returnToPlace();
  }

  /** Hands the part of the picture that is the clip's to the recorder. */
  protected _write(
    picture: HTMLCanvasElement,
    { recorder, size, edit }: Filming,
  ): Promise<void> {
    const { flight } = useFlightReplay.getState();
    const style = useClipStyle.getState();

    return recorder.add(picture, fitFrame(picture, size), {
      caption: flight && captionOf(edit, style, flight, this._film.seconds),
      look: style,
    });
  }

  /** Shows a clip over and over, to be edited. */
  protected _show(edit: ClipEdit): void {
    const { _film: film } = this;

    film.setSpeed(1);
    useClip.setState({ ...NO_CLIP, stage: "editing", edit });
    this.change(edit);
    film.seek(edit.fromSeconds);
    this._camera.begin();
    useFlightReplay.setState({ isPlaying: true });
  }

  /** The view that is best for a moment, or that of the visitor's own choice. */
  protected _viewFor({ killSeconds }: ClipPlan, isDirected: boolean): ClipView {
    const { _film: film } = this;
    const { shot, missile } = useFlightReplay.getState();

    if (killSeconds !== null && isDirected) {
      const killer = this._findKiller(killSeconds);

      return {
        shot: killer === null ? "cinematic" : "chase",
        jet: film.leadAt(killSeconds),
        missile: killer,
        pose: null,
      };
    }

    // One that is flown about stands still in no clip, but goes round
    const kept: ClipShot = shot === "free" ? "orbit" : shot;

    return {
      shot: kept,
      jet: film.jet,
      missile,
      pose: kept === "orbit" ? film.orbit.wanted : null,
    };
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
    this._film.pace = null;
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
    this._stopFilming();
    useFlightReplay.setState({ isPlaying: false });
    useClip.setState({ stage: "failed" });
  }

  protected _stopFilming(): void {
    const { _filming: filming } = this;

    this._take += 1;
    this._filming = null;
    this._isWaiting = false;
    void filming?.recorder.cancel().catch(() => {
      // It had failed, and there is nothing left of it
    });
  }

  protected _drop(): void {
    this._stopFilming();
    this._film.pace = null;
    this._film.frame = null;
    useClip.setState(NO_CLIP);
  }
}
