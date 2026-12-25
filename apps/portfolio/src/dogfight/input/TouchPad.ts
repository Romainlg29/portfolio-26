import { shapeStick } from "./Controller";
import type { Demand, InputDevice } from "./PilotInput";

/** What the fingers hold: the page's own sticks and buttons write it. */
export class TouchPad implements InputDevice {
  /** The stick, from -1 to 1: right, and down, which pulls */
  readonly stick = { right: 0, down: 0 };
  isFiring = false;

  /** @hot */
  read(demand: Demand): void {
    demand.roll += shapeStick(this.stick.right);
    demand.pitch += shapeStick(this.stick.down);
    demand.isFiring ||= this.isFiring;
  }

  release(): void {
    this.stick.right = 0;
    this.stick.down = 0;
    this.isFiring = false;
  }

  dispose(): void {
    this.release();
  }
}
