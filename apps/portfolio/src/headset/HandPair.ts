import {
  Group,
  type Object3D,
  type PerspectiveCamera,
  Quaternion,
} from "three";
import { cockpitInReach } from "./cockpitInReach";
import { Hand } from "./Hand";
import type { Panel } from "./panel";
import type { ScreenCursor } from "./ScreenCursor";
import type { SceneHand, SceneTouch } from "./SceneHand";

/**
 * What a hand does instead of pointing: a lever that it holds, a ring on the
 * floor so many metres off, or null for a hand that points.
 */
export type OtherUse = (hand: Hand) => Object3D | number | null;

type HandPairOptions = {
  session: XRSession;
  panels: readonly Panel[];
  /** What of the scene answers a mouse, if anything does */
  touch?: SceneTouch;
  /** What is on the screen where neither hand points at one */
  cursor: ScreenCursor;
};

const STRAIGHT = new Quaternion();

/**
 * The wearer's two hands, in the hangar and in a fight. Both point and press at
 * once, by the trigger or by the finger itself.
 */
export class HandPair extends Group {
  readonly left: Hand;
  readonly right: Hand;
  protected readonly _session: XRSession;
  protected readonly _panels: readonly Panel[];
  protected readonly _cursor: ScreenCursor;
  protected readonly _listening = new AbortController();
  /** The hand that last pressed: it comes first where both are on a thing */
  protected _first: Hand;

  constructor({ session, panels, touch, cursor }: HandPairOptions) {
    super();

    const { signal } = this._listening;
    const createScene = (): SceneHand | null => touch?.createHand() ?? null;

    this._session = session;
    this._panels = panels;
    this._cursor = cursor;
    this.left = new Hand("left", createScene());
    this.right = new Hand("right", createScene());
    this.add(this.left, this.right);
    this._first = this.right;
    this._putFirst(this.right);
    session.addEventListener("selectstart", this._take, { signal });
    session.addEventListener("select", this._press, { signal });
    session.addEventListener("selectend", this._letGo, { signal });
  }

  /**
   * Takes in where the hands are.
   * @param seat How the room is turned in the seat
   */
  track(frame: XRFrame, space: XRReferenceSpace, seat = STRAIGHT): void {
    this.updateWorldMatrix(true, true);
    this.left.source = null;
    this.right.source = null;
    for (const source of this._session.inputSources) {
      this._handOf(source).source = source;
    }
    this._aim(this.left, frame, space, seat);
    this._aim(this.right, frame, space, seat);
    this.left.grasp();
    this.right.grasp();
  }

  /** Has them do what they do, the first one first: it has what both are on. */
  act(otherUse: OtherUse, seconds: number): void {
    this._use(this._first, otherUse, seconds);
    this._use(this._other, otherUse, seconds);
    for (const panel of this._panels) {
      panel.light([this.left.item, this.right.item]);
    }
    this._lightCockpit();
  }

  /** Turns what is read to the eyes. */
  faceTo(camera: PerspectiveCamera): void {
    for (const panel of this._panels) panel.faceTo?.(camera);
    this.left.faceTo(camera);
    this.right.faceTo(camera);
  }

  /** Is on nothing any more. */
  leave(): void {
    this.left.leave();
    this.right.leave();
  }

  override dispose(): void {
    this._listening.abort();
    this.left.dispose();
    this.right.dispose();
    this._cursor.hide();
    cockpitInReach()?.hover(null);
    cockpitInReach()?.light(null);
  }

  protected get _other(): Hand {
    return this._first === this.left ? this.right : this.left;
  }

  /** What does not say which hand it is in is in the right one. */
  protected _handOf({ handedness }: XRInputSource): Hand {
    return handedness === "left" ? this.left : this.right;
  }

  protected _aim(
    hand: Hand,
    frame: XRFrame,
    space: XRReferenceSpace,
    seat: Quaternion,
  ): void {
    const { source } = hand;

    hand.aim(
      source && frame.getPose(source.targetRaySpace, space),
      source?.gripSpace && frame.getPose(source.gripSpace, space),
      seat,
    );
  }

  protected _use(hand: Hand, otherUse: OtherUse, seconds: number): void {
    if (!hand.visible) return;

    const use = otherUse(hand);

    if (hand.grip.isHolding) hand.work(seconds);
    else if (typeof use === "number") hand.reachTo(use);
    else if (use) hand.hold(use, seconds);
    else hand.point(this._panels, seconds);
  }

  /** The cockpit lights one thing: what the first hand is on, or the other. */
  protected _lightCockpit(): void {
    const aim = cockpitInReach();
    const found = this._first.cockpit.found ?? this._other.cockpit.found;

    aim?.hover(found?.point ?? this._cursor.point);
    aim?.light(this._first.control ?? this._other.control);
  }

  protected _putFirst(hand: Hand): void {
    this._first = hand;
    for (const { scene } of [this.left, this.right]) {
      if (scene) scene.isFirst = scene === hand.scene;
    }
  }

  protected readonly _take = ({ inputSource }: XRInputSourceEvent): void => {
    const hand = this._handOf(inputSource);

    if (!hand.visible || hand.isBusy) return;
    if (hand !== this._first) {
      this._putFirst(hand);
      // What the other hand had is this one's now
      hand.point(this._panels, 0);
    }
    hand.take();
  };

  protected readonly _press = ({ inputSource }: XRInputSourceEvent): void =>
    this._handOf(inputSource).press();

  protected readonly _letGo = ({ inputSource }: XRInputSourceEvent): void =>
    this._handOf(inputSource).letGo();
}
