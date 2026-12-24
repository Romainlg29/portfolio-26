import { MathUtils, type Object3D } from "three";
import { readNumber } from "@/scene/extras";
import { Spring } from "@/scene/Spring";
import type { MouseCord } from "./MouseCord";

/** How far the hand moves the mouse, from the middle of its mat. */
const REACH_ACROSS_METERS = 0.05;
const REACH_ALONG_METERS = 0.03;
/** What a wheel's notch scrolls in most browsers */
const NOTCH_PIXELS = 100;
/** As a hand holds it, and as it lets go of it */
const HELD_STIFFNESS = 38;
const RETURN_STIFFNESS = 7;

/** Moves the desk's mouse as the visitor's hand does. */
export class MouseRig {
  protected readonly _root: Object3D;
  protected readonly _cord: MouseCord;
  protected readonly _buttons: readonly (Object3D | undefined)[];
  protected readonly _wheel: Object3D | undefined;
  protected readonly _restAcross: number;
  protected readonly _restAlong: number;
  /** How the mouse is turned on the desk, about the vertical */
  protected readonly _turnRadians: number;
  protected readonly _place = new Spring(2, HELD_STIFFNESS);

  constructor(mouse: Object3D, cord: MouseCord) {
    const { quaternion } = mouse;

    this._root = mouse;
    this._cord = cord;
    this._buttons = [
      mouse.getObjectByName("MOUSE_Button_L"),
      mouse.getObjectByName("MOUSE_Button_R"),
    ];
    this._wheel = mouse.getObjectByName("MOUSE_Wheel");
    this._restAcross = mouse.position.x;
    this._restAlong = mouse.position.z;
    this._turnRadians = 2 * Math.atan2(quaternion.y, quaternion.w);
  }

  /** The pointer's place in the window, -1 to 1 across and up. */
  moveTo(across: number, up: number): void {
    this._place.stiffness = HELD_STIFFNESS;
    this._place.goals[0] = across;
    this._place.goals[1] = up;
  }

  /** Lets go of it: it eases back to the middle of its mat. */
  rest(): void {
    this._place.stiffness = RETURN_STIFFNESS;
    this._place.goals.fill(0);
    this.setButton(0, false);
    this.setButton(1, false);
  }

  /** Clicks or lets go of a button: 0 is the left, 1 the right. */
  setButton(index: number, isDown: boolean): void {
    const button = this._buttons[index];

    if (!button) return;

    // Its hinge is at its back, so its front goes down
    button.rotation.x = isDown
      ? -MathUtils.degToRad(readNumber(button, "press_deg"))
      : 0;
  }

  roll(pixels: number): void {
    const wheel = this._wheel;

    if (!wheel) return;

    const degrees = readNumber(wheel, "deg_per_notch");

    wheel.rotateX(MathUtils.degToRad((pixels / NOTCH_PIXELS) * degrees));
  }

  /**
   * Moves the mouse and its cord by a frame.
   * @returns Whether it is still moving
   * @hot
   */
  update(deltaSeconds: number): boolean {
    const isMoving = this._place.step(deltaSeconds);
    const { values } = this._place;
    const cosine = Math.cos(this._turnRadians);
    const sine = Math.sin(this._turnRadians);
    const right = values[0]! * REACH_ACROSS_METERS;
    const back = -values[1]! * REACH_ALONG_METERS;

    this._root.position.x = this._restAcross + right * cosine + back * sine;
    this._root.position.z = this._restAlong - right * sine + back * cosine;
    this._cord.follow(right, back);

    return isMoving;
  }
}
