import type { RootState, RootStore } from "@react-three/fiber";
import type { Intersection, Object3D, Raycaster } from "three";

/** Of the first pointer that is a hand, for none of the page's to have it. */
const FIRST_POINTER_ID = 7207;

type Handlers = NonNullable<RootState["events"]["handlers"]>;
type EventName = keyof Handlers;

/**
 * What finds the scene's things for the hands, in place of the window's mouse:
 * it is asked for whichever hand is being told of.
 */
export class SceneTouch {
  readonly store: RootStore;
  /** The hand whose events are being told */
  current: SceneHand | null = null;
  protected readonly _compute: RootState["events"]["compute"];
  protected readonly _hands: SceneHand[] = [];

  constructor(store: RootStore) {
    const { events, setEvents } = store.getState();

    this.store = store;
    this._compute = events.compute;
    setEvents({
      compute: (_event, state) => this.current?.aim(state),
      filter: (hits) => this.current?.note(hits) ?? hits,
    });
  }

  /** One more hand, which is another pointer to the scene. */
  createHand(): SceneHand {
    const hand = new SceneHand(this, FIRST_POINTER_ID + this._hands.length);

    this._hands.push(hand);

    return hand;
  }

  /** Whether another hand that comes first has a thing already. */
  isTaken(object: Object3D, by: SceneHand): boolean {
    return this._hands.some(
      (hand) => hand !== by && hand.isFirst && hand.object === object,
    );
  }

  dispose(): void {
    for (const hand of this._hands) hand.leave();
    this.store.getState().setEvents({
      compute: this._compute,
      filter: undefined,
    });
  }
}

/**
 * Has a hand in a headset be a mouse to all that answers one in the scene: the
 * monitors, the button, the jet. What they do for a press stays theirs. What
 * both hands are on answers the first only, as a monitor has one pointer.
 */
export class SceneHand {
  /** Whether it is the hand that last pressed something */
  isFirst = false;
  /** What it is on */
  object: Object3D | null = null;
  protected readonly _touch: SceneTouch;
  protected readonly _pointerId: number;
  protected _raycaster: Raycaster | null = null;
  protected _nearest: number | null = null;
  protected _isHolding = false;

  constructor(touch: SceneTouch, pointerId: number) {
    this._touch = touch;
    this._pointerId = pointerId;
  }

  /** Whether it has hold of a thing that goes along with it, as a slider. */
  get isHolding(): boolean {
    return this._isHolding;
  }

  /** @returns How far off what it is on is, or null for nothing */
  reach(raycaster: Raycaster): number | null {
    this._raycaster = raycaster;
    this._nearest = null;
    this.object = null;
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
    this.object = null;
    this._tell("onPointerCancel");
  }

  /** Has the scene look along its ray. */
  aim({ raycaster, camera }: RootState): void {
    if (!this._raycaster) return;

    raycaster.ray.copy(this._raycaster.ray);
    raycaster.camera = camera;
  }

  /** Takes in what was met, and gives what of it is to be told. */
  note(hits: Intersection[]): Intersection[] {
    const [first] = hits;

    this._nearest = first?.distance ?? null;
    this.object = first?.object ?? null;

    return first && this._touch.isTaken(first.object, this) ? [] : hits;
  }

  protected _tell(name: EventName, more: object = {}): void {
    const event = {
      pointerId: this._pointerId,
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
    const handlers = this._touch.store.getState().events.handlers as
      | Record<EventName, (event: unknown) => void>
      | undefined;

    this._touch.current = this;
    handlers?.[name](event);
  }
}
