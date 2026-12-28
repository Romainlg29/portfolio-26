import { type Raycaster, Vector3 } from "three";
import { hold, letGo, press, turnTo } from "@/jet/cockpit/actions";
import { createReached } from "@/jet/cockpit/CockpitAim";
import { describeControl } from "@/jet/cockpit/controlPose";
import type { Control } from "@/jet/cockpit/controls";
import { flight } from "@/jet/settings";
import { cockpitInReach } from "./cockpitInReach";

/** How far a hand moves for all that the stick or the throttle has. */
const STICK_METERS = 0.12;
const THROTTLE_METERS = 0.22;

const moved = new Vector3();

/**
 * A hand in the parked jet: it presses what it points at, and takes the stick
 * and the throttle along. The nose of the jet is towards minus z.
 */
export class CockpitHand {
  protected readonly _found = createReached();
  protected readonly _takenAt = new Vector3();
  protected _isOn = false;
  protected _held: Control | null = null;
  protected _throttle = 0;

  /** What it is on, in words. */
  get words(): string | null {
    const { control } = this._found;

    if (!this._isOn || !control) return null;

    const state = describeControl(control);

    return state ? `${control.label}: ${state}` : control.label;
  }

  /** @returns How far off what it is on is, or null for nothing */
  reach(raycaster: Raycaster): number | null {
    const { _found: found, _held: held } = this;

    if (held) {
      this._pull(held, raycaster.ray.origin);

      return found.distance;
    }

    const aim = cockpitInReach();

    this._isOn = aim?.reachAlong(raycaster, found) ?? false;
    aim?.hover(this._isOn ? found.point : null);
    aim?.light(this._isOn ? found.control : null);

    return this._isOn ? found.distance : null;
  }

  take(raycaster: Raycaster): void {
    const { control, point } = this._found;

    if (!this._isOn) return;
    if (control?.kind === "stick" || control?.kind === "throttle") {
      this._held = control;
      this._takenAt.copy(raycaster.ray.origin);
      this._throttle = flight.values.throttle;
    } else if (control) press(control.id);
    else if (point) cockpitInReach()?.pressScreen(point);
  }

  letGo(): void {
    if (this._held?.kind === "stick") letGo();
    this._held = null;
  }

  leave(): void {
    const aim = cockpitInReach();

    this.letGo();
    this._isOn = false;
    aim?.hover(null);
    aim?.light(null);
  }

  protected _pull(control: Control, hand: Vector3): void {
    moved.copy(hand).sub(this._takenAt);
    if (control.kind === "stick") {
      hold({ roll: moved.x / STICK_METERS, pitch: moved.z / STICK_METERS });
    } else {
      turnTo(control, this._throttle - moved.z / THROTTLE_METERS);
    }
  }
}
