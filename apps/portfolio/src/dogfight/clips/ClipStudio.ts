import type { Who } from "../combat/seats";
import { describeOpponent } from "../menu/flightWords";
import type { FlightReplay } from "../replay/FlightReplay";
import type { Theatre } from "../replay/Theatre";
import {
  type Section,
  type Shot,
  type Speed,
  useFlightReplay,
} from "../replay/useFlightReplay";
import { ClipCamera } from "./ClipCamera";
import { ClipDrafts, isDirected } from "./ClipDrafts";
import {
  type ClipEdit,
  elapsedAt,
  lengthOf,
  paceAt,
  withLength,
} from "./clipEdit";
import { clipSizeFor, fitFrame, type Size, windowSize } from "./clipPicture";
import { ClipPreview, GOES_ON_SECONDS } from "./ClipPreview";
import type { ClipRecorder } from "./ClipRecorder";
import { ClipSound } from "./ClipSound";
import { textsAt, TITLE_ID } from "./clipTexts";
import { planClip, planSection } from "./planClip";
import { NO_CLIP, useClip } from "./useClip";

/** Flown before the first frame, for its smoke to be in the air already. */
const LEAD_SECONDS = 1.5;
/** A jet that is lost this near to it is the one that the clip is about. */
const AT_KILL_SECONDS = 0.2;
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
  /** Which of its parts it is at */
  place: number;
};

/** As many changes as can be taken back. */
const MOST_PAST = 60;

const nameFile = (opponent: string, ending: string): string =>
  `dogfight-${opponent.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}.${ending}`;

/**
 * Makes a video of a moment of a replay. The flight goes on by one frame of the
 * video for each that is drawn, however long that takes: a slow device makes the
 * same clip as a fast one, only later.
 */
export class ClipStudio {
  protected readonly _film: FlightReplay;
  /** What is seen of the clip while it is edited */
  readonly preview: ClipPreview;
  protected readonly _camera: ClipCamera;
  protected readonly _drafts: ClipDrafts;
  /** What the last change was part of, such as a drag */
  protected _gesture: string | null = null;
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

  /** @param isLit Whether the world is seen in full light */
  constructor(film: FlightReplay, isLit: () => boolean = () => true) {
    this._film = film;
    this._camera = new ClipCamera(film);
    this._drafts = new ClipDrafts(film);
    this.preview = new ClipPreview(film, this._camera, isLit);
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

    if (!filming) return false;

    const { edit, place } = filming;

    return this._film.seconds >= edit.parts[place]!.fromSeconds;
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
    const view = this._drafts.viewFor(
      plan,
      section === null && isDirected(shot),
    );
    const title = describeOpponent(flight?.opponent ?? "");

    this._closesAfter = closesAfter;
    useClip.setState(NO_CLIP);
    this._show(this._drafts.make(plan, view, title));
  }

  /** Has it be about another kill, as long as it is now, and begins anew. */
  choose(killSeconds: number): void {
    const { _film: film } = this;
    const { edit } = useClip.getState();

    if (!edit) return;

    const plan = planClip(killSeconds, film.endSeconds, [killSeconds]);
    const title = edit.texts.find(({ id }) => id === TITLE_ID)?.words;
    const draft = this._drafts.make(
      plan,
      this._drafts.viewFor(plan, true),
      title ?? "",
    );
    const next = withLength(
      { ...draft, format: edit.format },
      0,
      lengthOf(edit),
      film.lastSeconds,
    );

    this.settle();
    this.change(next);
    this._show(next);
  }

  /**
   * Has the clip be another one from now on.
   * @param gesture What it is part of: all of a drag is taken back at once
   */
  change(edit: ClipEdit, gesture: string | null = null): void {
    const { edit: before, past } = useClip.getState();

    if (!before || before === edit) return;

    const isSame = gesture !== null && gesture === this._gesture;

    this._gesture = gesture;
    this._put(edit, {
      past: isSame ? past : [...past, before].slice(-MOST_PAST),
      future: [],
    });
  }

  /** What comes next is a change of its own. */
  settle(): void {
    this._gesture = null;
  }

  /** Takes the last change back. */
  undo(): void {
    const { edit, past, future } = useClip.getState();
    const before = past.at(-1);

    if (!edit || !before) return;

    this.settle();
    this._put(before, { past: past.slice(0, -1), future: [edit, ...future] });
  }

  /** Does again what was taken back. */
  redo(): void {
    const { edit, past, future } = useClip.getState();
    const [after] = future;

    if (!edit || !after) return;

    this.settle();
    this._put(after, { past: [...past, edit], future: future.slice(1) });
  }

  /** Has the preview stay where it is, as far as that is still in the clip. */
  protected _put(
    edit: ClipEdit,
    history: { past: readonly ClipEdit[]; future: readonly ClipEdit[] },
  ): void {
    const { edit: before, place } = useClip.getState();
    const at = Math.min(place, edit.parts.length - 1);
    const part = edit.parts[at]!;
    const isSame = part === before?.parts[place];

    useClip.setState({ ...history, edit, place: at });
    if (isSame) return;

    const { fromSeconds, untilSeconds } = part;
    const { seconds } = this._film;

    if (seconds >= fromSeconds && seconds < untilSeconds) {
      this._film.repeat({ fromSeconds, untilSeconds });
    } else this.preview.jump(at, seconds);
  }

  /** Goes back to what was filmed, or was about to be, to change it. */
  reopen(): void {
    const { edit } = useClip.getState();

    this._stopFilming();
    if (edit && this._film.isOpen) this._show(edit);
    else this.close();
  }

  /** Makes the video of what was edited. */
  async film(): Promise<void> {
    const { _film: film } = this;
    const { edit, stage } = useClip.getState();

    if (!film.isOpen || !edit || stage !== "editing") return;

    this._take += 1;

    const { _take: take } = this;
    const size = clipSizeFor(edit.format);

    this.preview.clear();
    useFlightReplay.setState({ isPlaying: false });
    useClip.setState({ stage: "filming", share: 0, file: null });
    try {
      const { ClipRecorder, FRAME_SECONDS } = await import("./ClipRecorder");
      const recorder = await ClipRecorder.create(size, edit.format.hasSound);

      if (take !== this._take) {
        await recorder.cancel();

        return;
      }

      film.repeat(null);
      this._filming = {
        recorder,
        frameSeconds: FRAME_SECONDS,
        sound: new ClipSound(film),
        size,
        edit,
        place: 0,
      };
      this._leadTo(0);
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

    if (stage === "editing" && edit) return this.preview.stepOf(edit, seconds);
    if (stage !== "filming") return seconds;

    const { _filming: filming, _film: film } = this;

    this._hasGoneOn = filming !== null && !this._isWaiting;
    if (!filming || this._isWaiting) return 0;

    const { parts, kills } = filming.edit;
    const part = parts[filming.place]!;

    // The window can be another one by now: a phone was turned
    film.frame = fitFrame(windowSize(), filming.size);
    film.pace = paceAt(part, film.seconds, kills);
    this._camera.follow(part);

    return filming.frameSeconds;
  }

  /** Flies to where a part of what is filmed begins, from a little before. */
  protected _leadTo(place: number): void {
    const { _filming: filming, _film: film } = this;

    if (!filming) return;

    const { fromSeconds } = filming.edit.parts[place]!;
    const isOn =
      place > 0 && Math.abs(film.seconds - fromSeconds) < GOES_ON_SECONDS;

    filming.place = place;
    if (!isOn) {
      film.seek(Math.max(fromSeconds - LEAD_SECONDS, 0));
      this._camera.begin();
    }
    useFlightReplay.setState({ isPlaying: true });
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

    const { stage, edit: shown } = useClip.getState();

    if (stage === "editing" && shown) this.preview.take(picture, shown);

    const { _filming: filming, _film: film } = this;

    if (!filming || !this._hasGoneOn) return;

    const { edit, sound, recorder, place } = filming;
    const { seconds } = film;

    this._hasGoneOn = false;
    if (this._isRolling) {
      sound.follow();
      void this._waitFor(this._write(picture, filming));
    }
    useClip.setState({ share: Math.min(recorder.seconds / lengthOf(edit), 1) });

    const isDone =
      seconds >= edit.parts[place]!.untilSeconds ||
      !useFlightReplay.getState().isPlaying;

    if (!isDone) return;
    if (place < edit.parts.length - 1) this._leadTo(place + 1);
    else void this._finish(filming);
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
    { recorder, size, edit, place }: Filming,
  ): Promise<void> {
    const { seconds } = this._film;

    return recorder.add(picture, fitFrame(picture, size), {
      texts: textsAt(edit, elapsedAt(edit, { place, seconds })),
      hasAddress: edit.format.hasAddress,
    });
  }

  /** Shows a clip from its start, to be edited. */
  protected _show(edit: ClipEdit): void {
    this._film.setSpeed(1);
    useClip.setState({ stage: "editing", share: 0, file: null, edit });
    this.settle();
    this.preview.begin();
    this.preview.goTo(0);
    useFlightReplay.setState({ isPlaying: true });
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
    this.preview.clear();
    this._film.pace = null;
    this._film.frame = null;
    useClip.setState(NO_CLIP);
  }
}
