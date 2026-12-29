import { MathUtils } from "three";
import { type Item, ITEMS, LIMITS } from "@/deck/arrangement";
import { extentOf } from "../layout";
import { aimPixels } from "../paintLock";
import { boxOf, keepOnPicture, placeItem, unmovedPlace } from "../placeItem";
import type { Box, Scope } from "../Scope";
import { aimAt, arrangementOf, changeItem, placeNow } from "./changeDisplay";
import { type Guides, snapBox } from "./snap";
import { choose, isItem, type Subject, useArranging } from "./useArranging";

/** The radius of the lock's circle, as `HELMET_REACH_RADIANS` of the rules. */
export const CIRCLE_RADIANS = MathUtils.degToRad(8);
/** How near a corner is taken by, and how near a line draws something to it. */
const CORNER_PIXELS = 14;
const SNAP_PIXELS = 6;
/** Moved no farther than this it was only pointed at, to choose it. */
const STARTS_PIXELS = 5;

export type Movable = Item | "circle";
type Point = { x: number; y: number };
/** Which side of the middle a corner is on, each way. */
type Corner = { across: -1 | 1; down: -1 | 1 };

const CORNERS: readonly Corner[] = [
  { across: -1, down: -1 },
  { across: 1, down: -1 },
  { across: 1, down: 1 },
  { across: -1, down: 1 },
];

const isMovable = (subject: Subject): subject is Movable =>
  subject === "circle" || isItem(subject);

const cornerOf = (box: Box, { across, down }: Corner): Point => ({
  x: across < 0 ? box.left : box.right,
  y: down < 0 ? box.top : box.bottom,
});

/** An item that is made larger by a corner: the one across from it stays. */
type Stretch = { item: Item; corner: Corner; still: Point; reach: number };

/** What a finger, a mouse or a headset's ray moves on the display. */
export class Arranger {
  /** The canvas that is painted on now, and how it is laid out */
  scope: Scope | null = null;
  /** What the thing that is dragged is in line with */
  guides: Guides = { x: null, y: null };
  /** What a pointer or a hand is on: only that has its outline */
  pointed: readonly (Subject | null)[] = [];
  protected _held: Movable | null = null;
  protected _stretch: Stretch | null = null;
  /** From where it is held to where it is drawn from */
  protected readonly _grip: Point = { x: 0, y: 0 };
  protected _from: Point | null = null;

  get isHolding(): boolean {
    return this._held !== null || this._stretch !== null;
  }

  /** What is dragged, but for one that is made larger. */
  get held(): Movable | null {
    return this._held;
  }

  /** What something takes up, or null for what is not on the display itself. */
  boxOf(subject: Subject): Box | null {
    const { scope } = this;

    if (!scope || !isMovable(subject)) return null;
    if (subject !== "circle") {
      return scope.isHung(subject) ? null : boxOf(subject, scope);
    }

    const reach = scope.pixelsOff(CIRCLE_RADIANS);
    const y = scope.middleY + aimPixels(scope);

    return {
      left: scope.middleX - reach,
      right: scope.middleX + reach,
      top: y - reach,
      bottom: y + reach,
    };
  }

  /** What is at a place of the picture: the smallest thing, where some overlap. */
  at(point: Point): Movable | null {
    const { scope } = this;

    if (!scope) return null;

    return (
      this._cornerAt(point)?.item ??
      this._itemAt(scope, point) ??
      (this._isInCircle(scope, point) ? "circle" : null)
    );
  }

  /** Takes hold of what is there. What is nowhere is all of it. */
  take(point: Point): void {
    const { scope } = this;
    const stretch = this._cornerAt(point);

    this._from = point;

    if (stretch) {
      this._stretch = stretch;

      return;
    }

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
  move(point: Point): void {
    const { _held: held, _grip: grip, _stretch: stretch, _from: from } = this;

    if (from) {
      const most = STARTS_PIXELS * (this.scope?.scale ?? 1);

      if (Math.hypot(point.x - from.x, point.y - from.y) < most) return;

      this._from = null;
    }

    if (stretch) this._size(stretch, point);
    else if (held !== null) {
      this._moveTo(held, { x: point.x + grip.x, y: point.y + grip.y }, true);
    }
  }

  /** Lets go of it, and keeps it there. */
  letGo(): void {
    const held = this._stretch?.item ?? this._held;

    this._held = null;
    this._stretch = null;
    this.guides = { x: null, y: null };
    if (held === "circle") aimAt(arrangementOf().aimDegrees);
    else if (held !== null) changeItem(held, {});
  }

  /** Moves what is chosen by some pixels, as the arrow keys do. */
  nudge(subject: Subject, right: number, down: number): void {
    const { scope } = this;

    if (!scope || this.isHolding || !isMovable(subject)) return;

    if (subject === "circle") {
      aimAt(arrangementOf().aimDegrees + Math.sign(down));
    } else {
      const { x, y } = placeItem(subject, scope);

      this._moveTo(subject, { x: x + right, y: y + down });
      changeItem(subject, {});
    }
  }

  protected _itemAt(scope: Scope, { x, y }: Point): Item | null {
    let found: Item | null = null;
    let least = Infinity;

    for (const item of ITEMS) {
      if (scope.isHung(item)) continue;

      const { left, right, top, bottom } = boxOf(item, scope);
      const area = (right - left) * (bottom - top);

      if (x < left || x > right || y < top || y > bottom || area >= least) {
        continue;
      }

      found = item;
      least = area;
    }

    return found;
  }

  /** The corner of what is chosen that is there: nothing else shows its own. */
  protected _cornerAt({ x, y }: Point): Stretch | null {
    const { scope } = this;
    const { subject: item } = useArranging.getState();

    if (!scope || !isItem(item) || scope.isHung(item)) return null;

    const box = boxOf(item, scope);

    for (const corner of CORNERS) {
      const at = cornerOf(box, corner);

      if (Math.hypot(at.x - x, at.y - y) > CORNER_PIXELS * scope.scale) {
        continue;
      }

      const across = corner.across === 1 ? -1 : 1;
      const down = corner.down === 1 ? -1 : 1;
      const still = cornerOf(box, { across, down });
      const { size } = placeNow(item);

      return {
        item,
        corner,
        still,
        // For a size of 1
        reach: Math.hypot(at.x - still.x, at.y - still.y) / size,
      };
    }

    return null;
  }

  protected _size(
    { item, corner, still, reach }: Stretch,
    { x, y }: Point,
  ): void {
    const { scope } = this;

    if (!scope) return;

    const { least, most } = LIMITS.size;
    const size = MathUtils.clamp(
      Math.hypot(x - still.x, y - still.y) / reach,
      least,
      most,
    );
    const { left, right, top, bottom } = extentOf(item, scope);
    const drawn = size * scope.arrangement.text;

    changeItem(item, { size }, false);
    this._put(scope, item, drawn, {
      x: still.x - (corner.across < 0 ? right : left) * drawn,
      y: still.y - (corner.down < 0 ? bottom : top) * drawn,
    });
  }

  protected _moveTo(subject: Movable, to: Point, snaps = false): void {
    const { scope } = this;

    if (!scope) return;

    if (subject === "circle") {
      const perRadian = scope.pixelsOff(Math.PI / 4);

      aimAt(MathUtils.radToDeg(Math.atan(to.y / perRadian)), false);

      return;
    }

    const { size } = placeItem(subject, scope);

    this._put(
      scope,
      subject,
      size,
      snaps ? this._snap(scope, subject, size, to) : to,
    );
  }

  /** Lines it up with what it is dragged past. */
  protected _snap(scope: Scope, item: Item, size: number, to: Point): Point {
    const { left, right, top, bottom } = extentOf(item, scope);
    const others = ITEMS.filter(
      (other) =>
        other !== item &&
        !scope.isHung(other) &&
        scope.arrangement.items[other]?.isHidden !== true,
    );
    const snapped = snapBox(
      {
        left: to.x + left * size,
        right: to.x + right * size,
        top: to.y + top * size,
        bottom: to.y + bottom * size,
      },
      others.map((other) => boxOf(other, scope)),
      { x: scope.middleX, y: scope.middleY },
      SNAP_PIXELS * scope.scale,
    );

    this.guides = snapped.guides;

    return { x: to.x + snapped.right, y: to.y + snapped.down };
  }

  protected _put(scope: Scope, item: Item, size: number, to: Point): void {
    const { height, arrangement } = scope;
    const rest = unmovedPlace(item, scope);
    // Dragged past the edge, it comes back from there at once
    const { x, y } = keepOnPicture(item, scope, to, size);

    changeItem(
      item,
      {
        right: (x - rest.x) / height,
        down: (y - rest.y) / height - arrangement.down,
      },
      false,
    );
  }

  protected _isInCircle(scope: Scope, { x, y }: Point): boolean {
    const away = Math.hypot(
      x - scope.middleX,
      y - scope.middleY - aimPixels(scope),
    );

    return away < scope.pixelsOff(CIRCLE_RADIANS);
  }
}
