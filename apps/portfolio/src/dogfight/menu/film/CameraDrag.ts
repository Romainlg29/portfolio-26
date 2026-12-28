import type { FlightReplay } from "../../replay/FlightReplay";

/** A press that moves by less is no drag. No finger is as still as a mouse. */
const HOLDS_PIXELS = 4;
const FINGER_HOLDS_PIXELS = 14;
const ZOOM_A_PIXEL = 0.0015;
/** A trackpad's pinch comes as a wheel that hardly turns. */
const PINCH_TIMES = 6;
const PIXELS_A_LINE = 16;

/** @param isTouch Whether it was by a finger, and not by a mouse */
type OnPress = (isTouch: boolean) => void;
type Place = { x: number; y: number };

/** Takes a replay's camera by the mouse, by fingers or by a trackpad. */
export class CameraDrag {
  protected readonly _film: Pick<FlightReplay, "turn" | "zoom">;
  protected readonly _pointers = new Map<number, Place>();
  protected readonly _onPress: OnPress;
  protected _isDragging = false;
  protected _holdsPixels = HOLDS_PIXELS;

  /** @param onPress Is told of a press that was no drag */
  constructor(
    film: Pick<FlightReplay, "turn" | "zoom">,
    onPress: OnPress = () => {},
  ) {
    this._film = film;
    this._onPress = onPress;
  }

  /**
   * Listens to what is done on an element.
   * @returns How to stop
   */
  connect(element: HTMLElement): () => void {
    const listening = new AbortController();
    const { signal } = listening;
    const letGo = ({ pointerId }: PointerEvent): void => this.letGo(pointerId);

    element.addEventListener(
      "pointerdown",
      (event) => {
        // The first finger: whatever is held still was never told to be let go of
        if (event.isPrimary) this._pointers.clear();
        this._holdsPixels =
          event.pointerType === "touch" ? FINGER_HOLDS_PIXELS : HOLDS_PIXELS;
        this.take(event.pointerId, { x: event.clientX, y: event.clientY });
        element.setPointerCapture(event.pointerId);
      },
      { signal },
    );
    element.addEventListener(
      "pointermove",
      ({ pointerId, clientX, clientY }) =>
        this.move(pointerId, { x: clientX, y: clientY }),
      { signal },
    );
    element.addEventListener(
      "pointerup",
      (event) => {
        const isPress = !this._isDragging && this._pointers.size === 1;

        letGo(event);
        if (isPress) this._onPress(event.pointerType === "touch");
      },
      { signal },
    );
    element.addEventListener("pointercancel", letGo, { signal });
    element.addEventListener(
      "wheel",
      (event) => {
        // Else a pinch makes the page larger
        event.preventDefault();
        this.wheel(event);
      },
      { signal, passive: false },
    );

    return () => {
      listening.abort();
      this._pointers.clear();
    };
  }

  take(pointer: number, place: Place): void {
    if (this._pointers.size === 0) this._isDragging = false;
    this._pointers.set(pointer, place);
  }

  move(pointer: number, place: Place): void {
    const before = this._pointers.get(pointer);

    if (!before) return;

    const right = place.x - before.x;
    const down = place.y - before.y;

    this._isDragging ||= Math.hypot(right, down) >= this._holdsPixels;
    if (!this._isDragging) return;

    const { size } = this._pointers;
    const apart = this._spread();

    this._pointers.set(pointer, place);
    // Of two fingers, each brings half of the turn
    this._film.turn(right / size, down / size);
    if (size === 2 && apart > 0) {
      this._film.zoom(apart / Math.max(this._spread(), 1));
    }
  }

  letGo(pointer: number): void {
    this._pointers.delete(pointer);
  }

  wheel({
    deltaY,
    deltaMode,
    ctrlKey,
  }: Pick<WheelEvent, "deltaY" | "deltaMode" | "ctrlKey">): void {
    const pixels =
      deltaY *
      (deltaMode === 0 ? 1 : PIXELS_A_LINE) *
      (ctrlKey ? PINCH_TIMES : 1);

    this._film.zoom(Math.exp(pixels * ZOOM_A_PIXEL));
  }

  /** How far two fingers are apart. */
  protected _spread(): number {
    const [one, two] = this._pointers.values();

    return one && two ? Math.hypot(one.x - two.x, one.y - two.y) : 0;
  }
}
