import type { RootState, RootStore } from "@react-three/fiber";
import type { Intersection, Raycaster } from "three";

/** Of the pointer that a hand is, for none of the page's own to have it. */
const POINTER_ID = 7207;

type Handlers = NonNullable<RootState["events"]["handlers"]>;
type EventName = keyof Handlers;

/**
 * Has a hand in a headset be a mouse to all that answers one in the scene: the
 * monitors, the button, the jet. What they do for a press stays theirs.
 */
export class SceneHand {
  protected readonly _store: RootStore;
  protected readonly _compute: RootState["events"]["compute"];
  protected _raycaster: Raycaster | null = null;
  protected _nearest: number | null = null;
  protected _isHolding = false;

  constructor(store: RootStore) {
    const { events, setEvents } = store.getState();

    this._store = store;
    this._compute = events.compute;
    setEvents({
      compute: (_event, state) => this._aim(state),
      filter: (hits) => this._note(hits),
    });
  }

  /** @returns How far off what it is on is, or null for nothing */
  reach(raycaster: Raycaster): number | null {
    this._raycaster = raycaster;
    this._nearest = null;
    this._tell("onPointerMove");

    return this._nearest;
  }

  take(): void {
    this._tell("onPointerDown", { buttons: 1 });
  }

  /** Lets go, which presses what it is still on. */
  letGo(isPress: boolean): void {
    this._tell("onPointerUp");
    if (isPress) this._tell("onClick");
    // A slider that was held is only given back so: no frame of the window comes
    if (this._isHolding) this.leave();
  }

  scroll(pixels: number): void {
    this._tell("onWheel", { deltaY: pixels });
  }

  /** Is on nothing any more. */
  leave(): void {
    this._isHolding = false;
    this._tell("onPointerCancel");
  }

  dispose(): void {
    this.leave();
    this._store.getState().setEvents({
      compute: this._compute,
      filter: undefined,
    });
  }

  protected _aim({ raycaster, camera }: RootState): void {
    if (!this._raycaster) return;

    raycaster.ray.copy(this._raycaster.ray);
    raycaster.camera = camera;
  }

  protected _note(hits: Intersection[]): Intersection[] {
    this._nearest = hits[0]?.distance ?? null;

    return hits;
  }

  protected _tell(name: EventName, more: object = {}): void {
    const event = {
      pointerId: POINTER_ID,
      pointerType: "mouse",
      button: 0,
      buttons: 0,
      // It moves nowhere in the window, so no press of it is a drag
      clientX: 0,
      clientY: 0,
      offsetX: 0,
      offsetY: 0,
      target: {
        setPointerCapture: () => {
          this._isHolding = true;
        },
        releasePointerCapture: () => {},
      },
      ...more,
    };
    const handlers = this._store.getState().events.handlers as
      | Record<EventName, (event: unknown) => void>
      | undefined;

    handlers?.[name](event);
  }
}
