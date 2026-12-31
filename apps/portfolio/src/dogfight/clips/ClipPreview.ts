import type { FlightReplay } from "../replay/FlightReplay";
import { useFlightReplay } from "../replay/useFlightReplay";
import type { ClipCamera } from "./ClipCamera";
import {
  type ClipEdit,
  elapsedAt,
  lengthOf,
  paceAt,
  placeAt,
} from "./clipEdit";
import type { Frame } from "./clipPicture";
import { ClipThumbs, type Look } from "./ClipThumbs";
import { useClip } from "./useClip";

/** The last moment is no longer one of the clip. */
const BEFORE_END_SECONDS = 1 / 30;
/** A part that goes on this near to where the last one ended has no jump. */
export const GOES_ON_SECONDS = 0.05;

/** Where the clip's frame is in the picture of the whole window. */
const frameIn = (
  { width: pixels }: HTMLCanvasElement,
  { frame }: FlightReplay,
): Frame | null => {
  if (!frame) return null;

  const ratio = pixels / innerWidth;

  return {
    left: frame.left * ratio,
    top: frame.top * ratio,
    width: frame.width * ratio,
    height: frame.height * ratio,
  };
};

/** Lays over the preview what is seen in it just now. */
const cover = (
  screen: HTMLCanvasElement,
  picture: HTMLCanvasElement,
  { left, top, width, height }: Frame,
): void => {
  screen.width = Math.round(width);
  screen.height = Math.round(height);
  screen
    .getContext("2d")!
    .drawImage(picture, left, top, width, height, 0, 0, width, height);
  screen.hidden = false;
};

/** What is drawn right after it opens is not all there yet. */
const SETTLES_FRAMES = 12;

/**
 * Shows a clip while it is edited: its parts one after the other, again and again.
 * It also takes the small pictures of it, behind the last picture that was seen.
 */
export class ClipPreview {
  readonly thumbs = new ClipThumbs();
  /** Has only the part that it is in be shown again and again */
  isLooping = false;
  /** Lies over the picture while others are taken behind it */
  screen: HTMLCanvasElement | null = null;

  protected readonly _film: FlightReplay;
  protected readonly _camera: ClipCamera;
  protected _looks: Look[] = [];
  /** The one that this frame is drawn for */
  protected _look: Look | null = null;
  /** Where it was before the first of them */
  protected _backTo: number | null = null;
  /** How many frames until what is drawn is the clip again */
  protected _untilShown = 0;

  constructor(film: FlightReplay, camera: ClipCamera) {
    this._film = film;
    this._camera = camera;
  }

  /** Where it is, in seconds of the clip. */
  get elapsed(): number {
    const { edit, place } = useClip.getState();
    const seconds = this._backTo ?? this._film.seconds;

    return edit ? elapsedAt(edit, { place, seconds }) : 0;
  }

  /** Has it be at a moment of the clip. */
  goTo(elapsed: number): void {
    const { edit } = useClip.getState();

    if (!edit) return;

    const most = lengthOf(edit) - BEFORE_END_SECONDS;
    const { place, seconds } = placeAt(
      edit,
      Math.min(Math.max(elapsed, 0), most),
    );

    this.jump(place, seconds);
  }

  /** Has it be at a moment of one of its parts. */
  jump(place: number, seconds: number): void {
    const { edit, place: before } = useClip.getState();
    const part = edit?.parts[place];

    if (!part) return;
    if (place !== before) useClip.setState({ place });

    const { fromSeconds, untilSeconds } = part;

    // Whoever goes elsewhere has no need of what was still to be taken
    this._looks = [];
    this._backTo = null;
    this._look = null;
    this._film.repeat({ fromSeconds, untilSeconds });
    this._film.seek(
      Math.min(
        Math.max(seconds, fromSeconds),
        untilSeconds - BEFORE_END_SECONDS,
      ),
    );
    this._camera.begin();
  }

  togglePlay(): void {
    const { edit } = useClip.getState();
    const { isPlaying } = useFlightReplay.getState();

    if (!edit) return;

    const isAtEnd = this.elapsed >= lengthOf(edit) - 2 * BEFORE_END_SECONDS;

    if (!isPlaying && isAtEnd) this.goTo(0);
    useFlightReplay.setState({ isPlaying: !isPlaying });
  }

  /** Takes small pictures from elsewhere, or of what was not seen yet. */
  scan(looks: readonly Look[]): void {
    this._looks = looks.filter((look) => this.thumbs.isMissing(look));
  }

  /** It is a clip again of which nothing is known. */
  clear(): void {
    this._looks = [];
    this._look = null;
    this._backTo = null;
    this._untilShown = 0;
    this.isLooping = false;
    this.thumbs.clear();
    this._film.onRepeat = null;
  }

  /** Begins, or goes on once the clip was changed. */
  begin(): void {
    this._film.onRepeat = () => this._goOn();
    this._untilShown = SETTLES_FRAMES;
  }

  /**
   * How much goes by in the frame that is about to be drawn.
   * @hot
   */
  stepOf(edit: ClipEdit, seconds: number): number {
    if (this._look) return 0;

    const part = edit.parts[useClip.getState().place];

    if (!part) return 0;

    this._film.pace = paceAt(part, this._film.seconds, edit.kills);
    this._camera.follow(part);

    return seconds;
  }

  /** Takes in the frame that was drawn. */
  take(picture: HTMLCanvasElement, edit: ClipEdit): void {
    const { _look: look, screen, _film: film } = this;
    const frame = frameIn(picture, film);

    if (!frame) return;
    if (look) this.thumbs.keep(picture, frame, look);
    else this._takeSeen(picture, frame, edit);

    if (this._looks.length > 0 && screen) {
      if (screen.hidden !== false) cover(screen, picture, frame);
      this._backTo ??= film.seconds;
      this._show(this._looks.shift()!);
      this._untilShown = 2;

      return;
    }

    if (this._backTo !== null) {
      this.jump(useClip.getState().place, this._backTo);
    }
    this._look = null;
    this._untilShown -= 1;
    if (screen?.hidden === false && this._untilShown <= 0) screen.hidden = true;
  }

  /** What is played anyway is taken as it goes by. */
  protected _takeSeen(
    picture: HTMLCanvasElement,
    frame: Frame,
    edit: ClipEdit,
  ): void {
    const { _film: film, thumbs } = this;
    const view = edit.parts[useClip.getState().place];

    if (!view || this._untilShown > 0) return;

    const look = { view, seconds: film.seconds, shape: edit.format.shape };

    if (thumbs.isMissing(look)) thumbs.keep(picture, frame, look);
  }

  /** Has the next frame be one from there. */
  protected _show(look: Look): void {
    this._film.repeat(null);
    this._film.seek(look.seconds);
    this._camera.begin();
    this._camera.follow(look.view);
    this._look = look;
  }

  /** From the end of a part to the next one, and from the last to the first. */
  protected _goOn(): void {
    const { edit, place } = useClip.getState();

    if (!edit) return;

    const next = this.isLooping ? place : (place + 1) % edit.parts.length;
    const { fromSeconds, untilSeconds } = edit.parts[next]!;
    const isOn =
      next > place &&
      Math.abs(this._film.seconds - fromSeconds) < GOES_ON_SECONDS;

    if (!isOn) {
      this.jump(next, fromSeconds);

      return;
    }

    useClip.setState({ place: next });
    this._film.repeat({ fromSeconds, untilSeconds });
  }
}
