import type { RootStore } from "@react-three/fiber";
import { Group, type PerspectiveCamera } from "three";
import { currentRoute } from "@/router";
import { cockpitInReach } from "./cockpitInReach";
import { BUTTONS, isDown, thumbOf } from "./gamepad";
import { Hand } from "./Hand";
import type { Panel } from "./panel";
import { SceneTouch } from "./SceneHand";
import { SeatGrips } from "./SeatGrips";
import { StoreBoard } from "./StoreBoard";
import { StoreMarks } from "./StoreMarks";
import { Strides } from "./Strides";
import { goBack, WayPlates } from "./WayPlates";
import type { Wearer } from "./Wearer";

const PIXELS_A_SECOND = 1100;
/** A frame that came late scrolls no farther than this. */
const LONGEST_SECONDS = 0.1;
const SIDES = ["left", "right"] as const;

type HandSide = (typeof SIDES)[number];

type HandsOptions = {
  session: XRSession;
  store: RootStore;
  wearer: Wearer;
};

/**
 * What the wearer's two hands do in the hangar, both at once: each points and
 * presses, B or Y goes back, and a thumbstick's press puts them in their place
 * again. In the seat the grips have the stick and the throttle (`SeatGrips`),
 * and on foot the thumbsticks go about (`Strides`).
 */
export class Hands extends Group {
  protected readonly _session: XRSession;
  protected readonly _wearer: Wearer;
  protected readonly _touch: SceneTouch;
  protected readonly _hands: Readonly<Record<HandSide, Hand>>;
  protected readonly _grips = new SeatGrips();
  protected readonly _strides: Strides;
  protected readonly _ways: WayPlates;
  protected readonly _marks = new StoreMarks();
  protected readonly _board = new StoreBoard();
  protected readonly _panels: readonly Panel[];
  protected readonly _listening = new AbortController();
  /** Gives the page back */
  protected readonly _leave: () => void;
  /** The hand that last pressed: it comes first where both are on a thing */
  protected _first: HandSide = "right";
  protected readonly _down = new Set<string>();
  protected _last = 0;

  constructor({ session, store, wearer }: HandsOptions) {
    super();

    const { signal } = this._listening;

    this._session = session;
    this._wearer = wearer;
    this._touch = new SceneTouch(store);
    this._hands = {
      left: new Hand(this._touch.createHand()),
      right: new Hand(this._touch.createHand()),
    };
    this._leave = () => void session.end();
    this._strides = new Strides(wearer);
    this._ways = new WayPlates({
      leave: this._leave,
      center: () => wearer.center(),
    });
    this._panels = [this._ways, this._board, this._marks];
    this.add(
      this._marks,
      this._board,
      this._ways,
      this._strides,
      this._hands.left,
      this._hands.right,
    );
    this._putFirst("right");
    session.addEventListener("selectstart", this._take, { signal });
    session.addEventListener("select", this._press, { signal });
    session.addEventListener("selectend", this._letGo, { signal });
  }

  /** Hangs the ways out where the visitor now is. */
  arrive(): void {
    for (const side of SIDES) this._hands[side].leave();
    this._strides.stop();
    this._grips.release();
    this._ways.hangBy(this._wearer.stance);
  }

  /** Takes in where the hands are, and what they do. */
  track(frame: XRFrame, milliseconds: number): void {
    const { left, right } = this._hands;
    const { space } = this._wearer;
    const seconds = Math.min(
      LONGEST_SECONDS,
      (milliseconds - this._last) / 1000,
    );

    this._last = milliseconds;
    this._findSources();
    if (!space) return;
    if (cockpitInReach()) {
      const sources = { left: left.source, right: right.source };

      this._grips.track(frame, space, sources, seconds);
    } else this._grips.release();

    // The first hand has what both are on
    this._follow(this._first, frame, space);
    this._follow(this._first === "left" ? "right" : "left", frame, space);
    for (const panel of this._panels) panel.light([left.item, right.item]);
    this._lightCockpit();
    this._readButtons();
    this._scroll(seconds);
  }

  /** Turns what is read to the eyes. */
  faceTo(camera: PerspectiveCamera): void {
    for (const panel of this._panels) panel.faceTo?.(camera);
    for (const side of SIDES) this._hands[side].faceTo(camera);
  }

  override dispose(): void {
    this._listening.abort();
    this._grips.release();
    this._touch.dispose();
    this._ways.dispose();
    this._marks.dispose();
    this._board.dispose();
    this._strides.dispose();
    for (const side of SIDES) this._hands[side].dispose();
    cockpitInReach()?.hover(null);
    cockpitInReach()?.light(null);
  }

  /** Which controller, or bare hand, is which: they come and go. */
  protected _findSources(): void {
    this._hands.left.source = null;
    this._hands.right.source = null;
    for (const source of this._session.inputSources) {
      this._hands[this._sideOf(source)].source = source;
    }
  }

  /** What does not say which hand it is in is in the right one. */
  protected _sideOf({ handedness }: XRInputSource): HandSide {
    return handedness === "left" ? "left" : "right";
  }

  protected _follow(
    side: HandSide,
    frame: XRFrame,
    space: XRReferenceSpace,
  ): void {
    const hand = this._hands[side];
    const { source } = hand;

    hand.aim(source && frame.getPose(source.targetRaySpace, space));
    if (!hand.visible) return;

    const toRing = this._strides.follow(side, source, hand.raycaster.ray);

    if (this._grips.isHolding(side)) hand.rest();
    else if (toRing !== null) hand.reachTo(toRing);
    else hand.point(this._panels);
  }

  /** The cockpit lights one thing: what the first hand is on, or the other. */
  protected _lightCockpit(): void {
    const aim = cockpitInReach();

    if (!aim) return;

    const { left, right } = this._hands;
    const [first, other] =
      this._first === "left" ? [left, right] : [right, left];
    const found = first.cockpit.found ?? other.cockpit.found;

    aim.hover(found?.point ?? null);
    aim.light(found?.control ?? null);
  }

  protected _putFirst(side: HandSide): void {
    this._first = side;
    this._hands.left.scene.isFirst = side === "left";
    this._hands.right.scene.isFirst = side === "right";
  }

  protected readonly _take = ({ inputSource }: XRInputSourceEvent): void => {
    const side = this._sideOf(inputSource);
    const hand = this._hands[side];

    if (!hand.visible) return;
    if (side !== this._first) {
      this._putFirst(side);
      // What the other hand had is this one's now
      hand.point(this._panels);
    }
    hand.take();
  };

  protected readonly _press = ({ inputSource }: XRInputSourceEvent): void => {
    const hand = this._hands[this._sideOf(inputSource)];

    if (hand.visible) hand.press();
  };

  protected readonly _letGo = ({ inputSource }: XRInputSourceEvent): void =>
    this._hands[this._sideOf(inputSource)].letGo();

  protected _readButtons(): void {
    for (const side of SIDES) {
      const { source } = this._hands[side];

      if (this._goesDown(source, BUTTONS.upper, `${side} upper`)) {
        goBack(this._leave);
      }
      if (this._goesDown(source, BUTTONS.stick, `${side} stick`)) {
        this._wearer.center();
      }
    }
  }

  /** Whether a button went down in this frame. */
  protected _goesDown(
    source: XRInputSource | null,
    button: number,
    name: string,
  ): boolean {
    const isPressed = isDown(source, button);
    const wasPressed = this._down.has(name);

    if (isPressed) this._down.add(name);
    else this._down.delete(name);

    return isPressed && !wasPressed;
  }

  /** Each thumb scrolls the monitor that its own hand is on. */
  protected _scroll(seconds: number): void {
    if (currentRoute().station !== "console") return;

    for (const side of SIDES) {
      const { source, scene } = this._hands[side];
      const share = thumbOf(source, "down");

      if (share !== 0) scene.scroll(share * seconds * PIXELS_A_SECOND);
    }
  }
}
