import type { RootStore } from "@react-three/fiber";
import { Group, type PerspectiveCamera } from "three";
import { SEAT_HINTS } from "@/deck/controllers";
import { currentRoute } from "@/router";
import { ButtonEar } from "./ButtonEar";
import { cockpitInReach } from "./cockpitInReach";
import { BUTTONS, isDown, thumbOf } from "./gamepad";
import type { Hand } from "./Hand";
import { HandPair, type OtherUse } from "./HandPair";
import { ParkedLevers } from "./ParkedLevers";
import { SceneTouch } from "./SceneHand";
import { ScreenCursor } from "./ScreenCursor";
import { StoreBoard } from "./StoreBoard";
import type { HandSide } from "./SeatGrips";
import { StoreMarks } from "./StoreMarks";
import { Strides } from "./Strides";
import { goBack, WayPlates } from "./WayPlates";
import type { Wearer } from "./Wearer";

const PIXELS_A_SECOND = 1100;
/** A frame that came late scrolls no farther than this. */
const LONGEST_SECONDS = 0.1;

type HandsOptions = {
  session: XRSession;
  store: RootStore;
  wearer: Wearer;
};

/**
 * What the wearer's two hands do in the hangar, past pointing and pressing
 * (`HandPair`): B or Y goes back, and a thumbstick's press puts them in their
 * place again. In the seat the grips have the stick and the throttle
 * (`ParkedLevers`), and the thumb on that the screen's cursor, and on foot the thumbsticks go about (`Strides`).
 */
export class Hands extends Group {
  protected readonly _wearer: Wearer;
  protected readonly _touch: SceneTouch;
  protected readonly _pair: HandPair;
  protected readonly _levers = new ParkedLevers();
  protected readonly _cursor = new ScreenCursor();
  protected readonly _strides: Strides;
  protected readonly _ways: WayPlates;
  protected readonly _marks = new StoreMarks();
  protected readonly _board = new StoreBoard();
  /** Gives the page back */
  protected readonly _leave: () => void;
  protected readonly _down = new Set<string>();
  /** Has the buttons while the screen asks for one */
  protected readonly _ear = new ButtonEar();
  protected _isHeard = false;
  protected _last = 0;

  constructor({ session, store, wearer }: HandsOptions) {
    super();
    this._wearer = wearer;
    this._touch = new SceneTouch(store);
    this._leave = () => void session.end();
    this._strides = new Strides(wearer);
    this._ways = new WayPlates({
      leave: this._leave,
      center: () => wearer.center(),
    });
    this._pair = new HandPair({
      session,
      panels: [this._ways, this._board, this._marks],
      touch: this._touch,
      cursor: this._cursor,
    });
    this._pair.left.hint(SEAT_HINTS.left);
    this._pair.right.hint(SEAT_HINTS.right);
    this.add(this._marks, this._board, this._ways, this._strides, this._pair);
  }

  /** Hangs the ways out where the visitor now is. */
  arrive(): void {
    this._pair.leave();
    this._strides.stop();
    this._levers.release();
    this._ways.hangBy(this._wearer.stance);
  }

  /** Takes in where the hands are, and what they do. */
  track(frame: XRFrame, milliseconds: number): void {
    const { space } = this._wearer;
    const seconds = Math.min(
      LONGEST_SECONDS,
      (milliseconds - this._last) / 1000,
    );

    this._last = milliseconds;
    if (!space) return;

    this._pair.track(frame, space);
    if (cockpitInReach()) this._levers.track(this._pair, seconds);
    else this._levers.release();
    this._cursor.follow(this._levers.push, seconds);
    this._pair.act(this._otherUse, seconds);
    this._isHeard = this._ear.listen(this._pair, milliseconds);
    for (const hand of [this._pair.left, this._pair.right]) {
      this._readButtons(hand);
      this._scroll(hand, seconds);
    }
  }

  /** Turns what is read to the eyes. */
  faceTo(camera: PerspectiveCamera): void {
    this._pair.faceTo(camera);
  }

  override dispose(): void {
    this._levers.release();
    this._pair.dispose();
    this._touch.dispose();
    this._ways.dispose();
    this._marks.dispose();
    this._board.dispose();
    this._strides.dispose();
  }

  protected readonly _otherUse: OtherUse = ({ side, source, raycaster }) => {
    const toRing = this._strides.follow(side, source, raycaster.ray);

    return this._levers.isHolding(side)
      ? (cockpitInReach()?.grips[side] ?? null)
      : toRing;
  };

  protected _readButtons({ side, source }: Hand): void {
    if (this._goesDown(source, BUTTONS.upper, `${side} upper`)) {
      goBack(this._leave);
    }
    if (this._goesDown(source, BUTTONS.stick, `${side} stick`)) {
      this._pressStick(side);
    }
  }

  /** On the throttle it is the screen's cursor that a thumb presses. */
  protected _pressStick(side: HandSide): void {
    if (side === "left" && this._cursor.point) this._cursor.press();
    else this._wearer.center();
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

    return isPressed && !wasPressed && !this._isHeard;
  }

  /** Each thumb scrolls the monitor that its own hand is on. */
  protected _scroll({ source, scene }: Hand, seconds: number): void {
    if (currentRoute().station !== "console") return;

    const share = thumbOf(source, "down");

    if (share !== 0) scene?.scroll(share * seconds * PIXELS_A_SECOND);
  }
}
