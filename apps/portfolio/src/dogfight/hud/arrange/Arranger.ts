import { MathUtils } from "three";
import { type Item, ITEMS } from "@/deck/arrangement";
import { aimPixels } from "../paintLock";
import { boxOf, keepOnPicture, placeItem, unmovedPlace } from "../placeItem";
import type { Scope } from "../Scope";
import { aimAt, arrangementOf, changeItem } from "./changeDisplay";
import { choose, type Subject } from "./useArranging";

/** The radius of the lock's circle, as `HELMET_REACH_RADIANS` of the rules. */
export const CIRCLE_RADIANS = MathUtils.degToRad(8);

type Movable = Exclude<Subject, "all">;
type Point = { x: number; y: number };

/** What a finger, a mouse or a headset's ray moves on the display. */
export class Arranger {
  /** The canvas that is painted on now, and how it is laid out */
  scope: Scope | null = null;
  protected _held: Movable | null = null;
  /** From where it is held to where it is drawn from */
  protected readonly _grip: Point = { x: 0, y: 0 };

  get isHolding(): boolean {
    return this._held !== null;
  }

  /** What is at a place of the picture: the smallest thing, where some overlap. */
  at({ x, y }: Point): Movable | null {
    const { scope } = this;
    let found: Item | null = null;
    let least = Infinity;

    if (!scope) return null;

    for (const item of ITEMS) {
      const { left, right, top, bottom } = boxOf(item, scope);
      const area = (right - left) * (bottom - top);

      if (x < left || x > right || y < top || y > bottom || area >= least) {
        continue;
      }

      found = item;
      least = area;
    }

    return found ?? (this._isInCircle(scope, x, y) ? "circle" : null);
  }

  /** Takes hold of what is there. What is nowhere is all of it. */
  take(point: Point): void {
    const { scope } = this;
    const subject = this.at(point);

    choose(subject ?? "all");
    this._held = subject;
    if (!scope || subject === null) return;

    const from =
      subject === "circle"
        ? { x: 0, y: aimPixels(scope) }
        : placeItem(subject, scope);

    this._grip.x = from.x - point.x;
    this._grip.y = from.y - point.y;
  }

  /** Has what is held go along. */
  move({ x, y }: Point): void {
    const { _held: held, _grip: grip } = this;

    if (held !== null) this._moveTo(held, { x: x + grip.x, y: y + grip.y });
  }

  /** Lets go of it, and keeps it there. */
  letGo(): void {
    const held = this._held;

    this._held = null;
    if (held === "circle") aimAt(arrangementOf().aimDegrees);
    else if (held !== null) changeItem(held, {});
  }

  /** Moves what is chosen by some pixels, as the arrow keys do. */
  nudge(subject: Subject, right: number, down: number): void {
    const { scope } = this;

    if (!scope || subject === "all" || this._held !== null) return;

    if (subject === "circle") {
      aimAt(arrangementOf().aimDegrees + Math.sign(down));
    } else {
      const { x, y } = placeItem(subject, scope);

      this._moveTo(subject, { x: x + right, y: y + down });
      changeItem(subject, {});
    }
  }

  protected _moveTo(subject: Movable, to: Point): void {
    const { scope } = this;

    if (!scope) return;

    if (subject === "circle") {
      const perRadian = scope.pixelsOff(Math.PI / 4);

      aimAt(MathUtils.radToDeg(Math.atan(to.y / perRadian)), false);

      return;
    }

    const { height, arrangement } = scope;
    const rest = unmovedPlace(subject, scope);
    const { size } = placeItem(subject, scope);
    // Dragged past the edge, it comes back from there at once
    const { x, y } = keepOnPicture(subject, scope, to, size);

    changeItem(
      subject,
      {
        right: (x - rest.x) / height,
        down: (y - rest.y) / height - arrangement.down,
      },
      false,
    );
  }

  protected _isInCircle(scope: Scope, x: number, y: number): boolean {
    const away = Math.hypot(
      x - scope.middleX,
      y - scope.middleY - aimPixels(scope),
    );

    return away < scope.pixelsOff(CIRCLE_RADIANS);
  }
}
