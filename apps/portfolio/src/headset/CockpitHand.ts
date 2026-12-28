import { type Raycaster, Vector3 } from "three";
import { CONSOLE_WIDTH } from "@/consoles/regions";
import { hold, letGo, press, turnTo } from "@/jet/cockpit/actions";
import { hasBoard } from "@/jet/cockpit/boardOnScreen";
import { createReached, type Reached } from "@/jet/cockpit/CockpitAim";
import { describeControl } from "@/jet/cockpit/controlPose";
import type { Control } from "@/jet/cockpit/controls";
import { dropHandle, pullHandle, takeHandle } from "@/jet/cockpit/ejectPull";
import type { ScreenPoint } from "@/jet/cockpit/screens";
import { flyingSeat } from "@/jet/cockpit/seat";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { flight } from "@/jet/settings";
import { cockpitInReach } from "./cockpitInReach";

/** How far a hand moves for all that the stick or the throttle has. */
const STICK_METERS = 0.12;
const THROTTLE_METERS = 0.22;
/** How far it turns, or is raised, for all that a knob has. */
const KNOB_RADIANS = 2.2;
const KNOB_METERS = 0.18;
/** The handle takes its pull in a window's pixels. */
const HANDLE_PIXELS_A_METER = 1000;
/** Less than that on a knob, or on a screen, is a press. */
const DRAG_SHARE = 0.04;

/** Where a hand is in the seat, whose nose is to -z, and how far it is turned. */
export type Reaching = {
  raycaster: Raycaster;
  place: Vector3;
  twistRadians: number;
};

const moved = new Vector3();
const leant = { roll: 0, pitch: 0 };

/** What a finger does not do: they want a whole hand. */
const HELD_KINDS = new Set(["stick", "throttle", "handle"]);

const shareOf = ({ id, kind }: Control): number =>
  kind === "throttle"
    ? flight.values.throttle
    : (useCockpit.getState().knobs[id] ?? 0);

/**
 * A hand in the cockpit, parked or flying: it presses what it points at, turns
 * the knobs, pulls the handle, and draws along what a screen lets one draw.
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

    if (!this._isOn || !control) return null;

    const state = describeControl(control);

    return state ? `${control.label}: ${state}` : control.label;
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

    if (!this._isOn || (control && HELD_KINDS.has(control.kind))) return;
    if (control?.kind === "knob") press(control.id);
    else this.take(hand);
  }

  letGo(): void {
    const { _held: held, _drawn: drawn } = this;

    this._held = null;
    this._drawn = null;
    if (held?.kind === "stick") letGo();
    else if (held?.kind === "handle") dropHandle();
    else if (held?.kind === "knob" && !this._hasMoved) press(held.id);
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
    const { kind, id } = control;

    if (kind === "stick") {
      // In the air it is the grip's alone
      if (!flyingSeat()) this._held = control;
    } else if (kind === "throttle" || kind === "knob" || kind === "handle") {
      this._held = control;
      this._from = shareOf(control);
      if (kind === "handle") takeHandle();
    } else press(id);
  }

  /** @hot */
  protected _pull(control: Control, { place, twistRadians }: Reaching): void {
    moved.copy(place).sub(this._takenAt);
    if (control.kind === "stick") {
      leant.roll = moved.x / STICK_METERS;
      leant.pitch = moved.z / STICK_METERS;
      hold(leant);
    } else if (control.kind === "handle") {
      pullHandle(moved.y * HANDLE_PIXELS_A_METER);
    } else if (control.kind === "knob") {
      const turned =
        (this._takenTwist - twistRadians) / KNOB_RADIANS +
        moved.y / KNOB_METERS;

      this._hasMoved ||= Math.abs(turned) > DRAG_SHARE;
      if (this._hasMoved) turnTo(control, this._from + turned);
    } else turnTo(control, this._from - moved.z / THROTTLE_METERS);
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
