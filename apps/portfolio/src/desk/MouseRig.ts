import { MathUtils, type Object3D } from "three";
import { readNumber } from "@/scene/extras";

/** How far the hand moves the mouse, from the middle of its mat. */
const REACH_ACROSS_METERS = 0.05;
const REACH_ALONG_METERS = 0.03;
/** What a wheel's notch scrolls in most browsers */
const NOTCH_PIXELS = 100;

/** Moves the desk's mouse as the visitor's hand does. */
export class MouseRig {
  protected readonly _root: Object3D;
  protected readonly _buttons: readonly (Object3D | undefined)[];
  protected readonly _wheel: Object3D | undefined;
  protected readonly _restAcross: number;
  protected readonly _restAlong: number;
  /** How the mouse is turned on the desk, about the vertical */
  protected readonly _turnRadians: number;

  constructor(mouse: Object3D) {
    const { quaternion } = mouse;

    this._root = mouse;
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
    const cosine = Math.cos(this._turnRadians);
    const sine = Math.sin(this._turnRadians);
    const right = across * REACH_ACROSS_METERS;
    const back = -up * REACH_ALONG_METERS;

    this._root.position.x = this._restAcross + right * cosine + back * sine;
    this._root.position.z = this._restAlong - right * sine + back * cosine;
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
}
