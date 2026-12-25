import { MathUtils, type Object3D } from "three";
import { readNumber } from "@/scene/extras";
import { KeySprings } from "./KeySprings";

const GUARD = 0;
const CAP = 1;

/** The button for the jet: its guard, which lifts, and its cap. */
export class ButtonRig {
  protected readonly _springs = new KeySprings(2);
  protected readonly _guard: Object3D;
  protected readonly _cap: Object3D;
  protected readonly _capHeight: number;
  protected readonly _travelMeters: number;
  protected readonly _openRadians: number;

  constructor(button: Object3D) {
    this._guard = button.getObjectByName("BUTTON_Jet_Guard")!;
    this._cap = button.getObjectByName("BUTTON_Jet")!;
    this._capHeight = this._cap.position.y;
    this._travelMeters = readNumber(this._cap, "travel_m");
    this._openRadians = MathUtils.degToRad(readNumber(this._guard, "open_deg"));
  }

  liftGuard(): void {
    this._springs.press(GUARD);
  }

  press(): void {
    this._springs.press(CAP);
  }

  release(): void {
    this._springs.releaseAll();
  }

  /**
   * Moves both by a frame.
   * @returns Whether either is still moving
   * @hot
   */
  update(deltaSeconds: number): boolean {
    const isMoving = this._springs.step(deltaSeconds);
    const { depths } = this._springs;

    this._guard.rotation.x = depths[GUARD]! * this._openRadians;
    this._cap.position.y = this._capHeight - depths[CAP]! * this._travelMeters;

    return isMoving;
  }
}
