import { type Raycaster, Vector3 } from "three";
import { CONSOLE_WIDTH } from "@/consoles/regions";
import { press, turnTo } from "@/jet/cockpit/actions";
import { hasBoard } from "@/jet/cockpit/boardOnScreen";
import { createReached, type Reached } from "@/jet/cockpit/CockpitAim";
import { nameControl } from "@/jet/cockpit/controlPose";
import type { Control } from "@/jet/cockpit/controls";
import type { ScreenPoint } from "@/jet/cockpit/screens";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { cockpitInReach } from "./cockpitInReach";

/** How far it turns, or is raised, for all that a knob has. */
const KNOB_RADIANS = 2.2;
const KNOB_METERS = 0.18;
/** Less than that on a knob, or on a screen, is a press. */
const DRAG_SHARE = 0.04;

/** Where a hand is in the seat, whose nose is to -z, and how far it is turned. */
export type Reaching = {
  raycaster: Raycaster;
  place: Vector3;
  twistRadians: number;
};

/** So near to a button or a screen, a finger is there to press it. */
const BEFORE_METERS = 0.04;

/** What a finger presses. All the rest wants a whole hand (`ControlGrip`). */
const PRESSED_KINDS = new Set(["button", "pedal"]);

/**
 * A hand in the cockpit, parked or flying: it presses what it points at, turns
 * the knobs, and draws along what a screen lets one draw.
 */
export class CockpitHand {
  protected readonly _found = createReached();
  protected readonly _takenAt = new Vector3();
  protected _isOn = false;
  protected _held: Control | null = null;
  /** The point of a screen that is drawn along */
  protected _drawn: ScreenPoint | null = null;
  protected _hasMoved = false;
  protected _from = 0;
  protected _takenTwist = 0;

  /** What it is on, for the cockpit to light, or null. */
  get found(): Reached | null {
    return this._isOn ? this._found : null;
  }

  /** What it is on, in words. */
  get words(): string | null {
    const { control } = this._found;

    return this._isOn && control ? nameControl(control) : null;
  }

  /** What tells one thing it is on from the next. */
  get key(): string | null {
    const { control, point } = this._found;

    if (!this._isOn) return null;

    return control?.id ?? cockpitInReach()?.regionAt(point!)?.id ?? null;
  }

  /**
   * Finds what it is on. A menu is on a screen, and nothing else then counts.
   * @returns How far off that is, or null for nothing
   * @hot
   */
  reach(hand: Reaching): number | null {
    const { _found: found } = this;
    const aim = cockpitInReach();

    if (this._held) {
      this._pull(this._held, hand);

      return found.distance;
    }
    this._isOn = hasBoard()
      ? (aim?.screenAlong(hand.raycaster, found) ?? false)
      : (aim?.reachAlong(hand.raycaster, found) ?? false);
    if (this._drawn) this._draw(this._drawn);

    return this._isOn ? found.distance : null;
  }

  /**
   * Whether its finger is about to press something, nearer than what it could hold.
   * @param meters How far that is ahead, or null
   */
  isBefore(meters: number | null, others: number): boolean {
    const { control } = this._found;

    if (!this._isOn || meters === null) return false;
    if (control && !PRESSED_KINDS.has(control.kind)) return false;

    return meters < Math.min(others, BEFORE_METERS);
  }

  /** Takes what it is on by the trigger. */
  take({ place, twistRadians }: Reaching): void {
    const { control, point } = this._found;

    if (!this._isOn) return;

    this._hasMoved = false;
    this._takenAt.copy(place);
    this._takenTwist = twistRadians;
    if (point) this._takeScreen(point);
    else if (control) this._takeControl(control);
  }

  /** Presses what it is on by a finger. */
  touch(hand: Reaching): void {
    const { control } = this._found;

    if (this._isOn && (!control || PRESSED_KINDS.has(control.kind))) {
      this.take(hand);
    }
  }

  letGo(): void {
    const { _held: held, _drawn: drawn } = this;

    this._held = null;
    this._drawn = null;
    if (held && !this._hasMoved) press(held.id);
    if (drawn && !this._hasMoved) cockpitInReach()?.pressScreen(drawn);
  }

  /** Is on nothing any more, and has pressed nothing by that. */
  leave(): void {
    this._hasMoved = true;
    this.letGo();
    this._isOn = false;
  }

  protected _takeScreen(point: ScreenPoint): void {
    const aim = cockpitInReach();

    if (aim?.regionAt(point)?.pan) this._drawn = { ...point };
    else aim?.pressScreen(point);
  }

  protected _takeControl(control: Control): void {
    if (control.kind === "knob") {
      this._held = control;
      this._from = useCockpit.getState().knobs[control.id] ?? 0;
    } else press(control.id);
  }

  /** @hot */
  protected _pull(control: Control, { place, twistRadians }: Reaching): void {
    const raised = place.y - this._takenAt.y;
    const turned =
      (this._takenTwist - twistRadians) / KNOB_RADIANS + raised / KNOB_METERS;

    this._hasMoved ||= Math.abs(turned) > DRAG_SHARE;
    if (this._hasMoved) turnTo(control, this._from + turned);
  }

  /** Has what is drawn along on a screen go with the hand. */
  protected _draw(before: ScreenPoint): void {
    const { point } = this._found;

    if (!this._isOn || point?.screen !== before.screen) return;

    const across = point.across - before.across;
    const down = point.down - before.down;

    this._hasMoved ||= Math.hypot(across, down) > DRAG_SHARE;
    if (!this._hasMoved) return;

    cockpitInReach()
      ?.regionAt(before)
      ?.pan?.(across * CONSOLE_WIDTH, down * before.screen.console.height);
    before.across = point.across;
    before.down = point.down;
  }
}
