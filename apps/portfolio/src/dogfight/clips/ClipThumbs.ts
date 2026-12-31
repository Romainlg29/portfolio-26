import { create } from "zustand";
import type { ClipView } from "./clipEdit";
import type { ClipShape, Frame } from "./clipPicture";

/** A picture to be taken of the flight: when, and from where. */
export type Look = { view: ClipView; seconds: number; shape: ClipShape };

type Thumb = { seconds: number; address: string };

/** High, as fine as a phone shows it. */
const PIXELS = 104;
const QUALITY = 0.72;
/** Two of them this near to each other are as good as one. */
const EVERY_SECONDS = 0.5;

const ASPECTS: Readonly<Record<ClipShape, number>> = {
  wide: 16 / 9,
  tall: 9 / 16,
  square: 1,
};

export const aspectOf = (shape: ClipShape): number => ASPECTS[shape];

const nameView = ({ shot, jet, missile, pose }: ClipView, shape: ClipShape) => {
  const turned = pose
    ? [pose.yaw, pose.pitch, Math.log2(pose.meters)]
        .map((one) => one.toFixed(1))
        .join(",")
    : "";

  return `${shape} ${shot} ${jet} ${missile} ${turned}`;
};

/** Small pictures of what a clip shows, by view. They are kept while it is edited. */
export class ClipThumbs {
  /** Another number with each that is new */
  readonly use = create<{ count: number }>()(() => ({ count: 0 }));
  protected readonly _views = new Map<string, Thumb[]>();
  protected _canvas: HTMLCanvasElement | null = null;

  clear(): void {
    this._views.clear();
    this.use.setState({ count: 0 });
  }

  /** Whether there is none of that moment yet. */
  isMissing({ view, seconds, shape }: Look): boolean {
    const thumbs = this._views.get(nameView(view, shape));

    return (
      thumbs?.some(
        (thumb) => Math.abs(thumb.seconds - seconds) < EVERY_SECONDS,
      ) !== true
    );
  }

  /** The one that is nearest to a moment from there, if there is any. */
  find({ view, seconds, shape }: Look): string | null {
    let nearest: Thumb | null = null;
    let least = Infinity;

    for (const thumb of this._views.get(nameView(view, shape)) ?? []) {
      const apart = Math.abs(thumb.seconds - seconds);

      if (apart >= least) continue;

      nearest = thumb;
      least = apart;
    }

    return nearest?.address ?? null;
  }

  /** Keeps what was drawn, small. */
  keep(
    picture: HTMLCanvasElement,
    part: Frame,
    { view, seconds, shape }: Look,
  ): void {
    const { _views: views } = this;

    this._canvas ??= document.createElement("canvas");

    const { _canvas: canvas } = this;
    const context = canvas.getContext("2d")!;
    const name = nameView(view, shape);
    const { left, top, width, height } = part;

    canvas.width = Math.round(PIXELS * aspectOf(shape));
    canvas.height = PIXELS;
    context.drawImage(
      picture,
      left,
      top,
      width,
      height,
      0,
      0,
      canvas.width,
      canvas.height,
    );

    const thumb = { seconds, address: canvas.toDataURL("image/jpeg", QUALITY) };

    views.set(name, [...(views.get(name) ?? []), thumb]);
    this.use.setState(({ count }) => ({ count: count + 1 }));
  }
}
