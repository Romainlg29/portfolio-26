import type { ClipStudio } from "../../clips/ClipStudio";
import { type ClipText, textsAt } from "../../clips/clipTexts";
import { type Box, boxOf } from "../../clips/paintWords";
import { useClip } from "../../clips/useClip";
import { changeText, selectText } from "./editing";
import { useEditor } from "./useEditor";

type Point = { x: number; y: number };
type Held = {
  text: ClipText;
  from: Point;
  box: Box;
  isCorner: boolean;
  hasMoved: boolean;
};

const HOLDS_PIXELS = 4;
/** As far round the corner as a finger is wide. */
const CORNER_PIXELS = 22;
const SNAPS_WITHIN = 0.02;
const EDGE = 0.04;
const LEAST_SIZE = 0.4;
const MOST_SIZE = 3;

const clamp = (value: number, least: number, most: number): number =>
  Math.min(Math.max(value, least), most);

/** Takes hold of the words on the picture: to move them, or by a corner to size them. */
export class TextHand {
  /** Whether the words are held right in the middle, for a line to show it */
  isCentered = false;
  protected readonly _clips: ClipStudio;
  protected readonly _canvas: HTMLCanvasElement;
  protected _held: Held | null = null;

  constructor(clips: ClipStudio, canvas: HTMLCanvasElement) {
    this._clips = clips;
    this._canvas = canvas;
  }

  /**
   * Listens on an element, before whatever else does.
   * @returns How to stop
   */
  connect(element: HTMLElement): () => void {
    const listening = new AbortController();
    const options = { signal: listening.signal, capture: true };
    const listen = (
      type: "pointerdown" | "pointermove" | "pointerup" | "pointercancel",
      handle: (event: PointerEvent) => boolean,
    ): void =>
      element.addEventListener(
        type,
        (event) => {
          if (handle(event)) event.stopImmediatePropagation();
        },
        options,
      );

    listen("pointerdown", (event) => this._take(event, element));
    listen("pointermove", (event) => this._move(event));
    listen("pointerup", () => this._letGo(true));
    listen("pointercancel", () => this._letGo(false));

    return () => listening.abort();
  }

  /** The words that are selected and seen just now, and where. */
  selectedBox(): Box | null {
    const { selected } = useEditor.getState();
    const shown = this._shown().find(
      ({ id }) => selected?.type === "text" && selected.id === id,
    );

    return shown ? this._boxOf(shown) : null;
  }

  protected _shown(): readonly ClipText[] {
    const { edit } = useClip.getState();

    return edit
      ? textsAt(edit, this._clips.preview.elapsed).map(({ text }) => text)
      : [];
  }

  protected _boxOf(text: ClipText): Box {
    return boxOf(this._canvas.getContext("2d")!, this._canvas, text);
  }

  /** Where the pointer is, in the pixels of the canvas. */
  protected _pointOf({ clientX, clientY }: PointerEvent): Point {
    const { left, top, width } = this._canvas.getBoundingClientRect();
    const ratio = this._canvas.width / width;

    return { x: (clientX - left) * ratio, y: (clientY - top) * ratio };
  }

  protected _take(event: PointerEvent, element: HTMLElement): boolean {
    const from = this._pointOf(event);
    const corner = CORNER_PIXELS * devicePixelRatio;
    const { selected } = useEditor.getState();

    for (const text of this._shown().toReversed()) {
      const box = this._boxOf(text);
      const right = Math.abs(from.x - box.x);
      const down = Math.abs(from.y - box.y);
      const isSelected = selected?.type === "text" && selected.id === text.id;
      const isCorner =
        isSelected &&
        Math.hypot(
          from.x - (box.x + box.width / 2),
          from.y - (box.y + box.height / 2),
        ) < corner;
      const isOn =
        right < box.width / 2 && down < Math.max(box.height / 2, corner);

      if (!isCorner && !isOn) continue;

      this._held = { text, from, box, isCorner, hasMoved: false };
      element.setPointerCapture(event.pointerId);

      return true;
    }

    return false;
  }

  protected _move(event: PointerEvent): boolean {
    const { _held: held, _canvas: canvas } = this;

    if (!held) return false;

    const { text, from, box, isCorner } = held;
    const { x, y } = this._pointOf(event);
    const far = Math.hypot(x - from.x, y - from.y);

    held.hasMoved ||= far > HOLDS_PIXELS * devicePixelRatio;
    if (!held.hasMoved) return true;
    if (isCorner) {
      const before = Math.hypot(from.x - box.x, from.y - box.y);
      const times = Math.hypot(x - box.x, y - box.y) / before;

      this._change(text, {
        size: clamp(text.size * times, LEAST_SIZE, MOST_SIZE),
      });

      return true;
    }

    const right = text.x + (x - from.x) / canvas.width;
    const down = text.y + (y - from.y) / canvas.height;

    this.isCentered = Math.abs(right - 0.5) < SNAPS_WITHIN;
    this._change(text, {
      x: this.isCentered ? 0.5 : clamp(right, EDGE, 1 - EDGE),
      y: clamp(down, EDGE, 1 - EDGE),
    });

    return true;
  }

  protected _change(text: ClipText, changes: Partial<ClipText>): void {
    useEditor.setState({ selected: { type: "text", id: text.id } });
    changeText(this._clips, text.id, changes, `place ${text.id}`);
  }

  protected _letGo(isPress: boolean): boolean {
    const { _held: held } = this;

    if (!held) return false;

    this._held = null;
    this.isCentered = false;
    this._clips.settle();
    if (isPress && !held.hasMoved) selectText(held.text);

    return true;
  }
}
