import { type Item, PLAIN_ITEM } from "@/deck/arrangement";
import { extentOf, homeOf, isUnderHeading } from "./layout";
import type { Box, Scope, Spot } from "./Scope";

type Place = Pick<Spot, "x" | "y">;

/** Where an item goes on the picture, and how much larger it is drawn. */
export type Placed = Place & {
  size: number;
  /** Whether the pilot has put it there: then it goes out of nothing's way */
  isMoved: boolean;
};

/** Keeps something on the picture. One that is wider than that is in its middle. */
const keepOn = (
  at: number,
  before: number,
  after: number,
  length: number,
): number =>
  after - before > length
    ? (length - before - after) / 2
    : Math.min(Math.max(at, -before), length - after);

/** The nearest place for an item to be on the picture as a whole. */
export const keepOnPicture = (
  item: Item,
  scope: Scope,
  { x, y }: Place,
  size: number,
): Place => {
  const { left, right, top, bottom } = extentOf(item, scope);

  return {
    x: keepOn(x, left * size, right * size, scope.width),
    y: keepOn(y, top * size, bottom * size, scope.height),
  };
};

/**
 * Where an item is before the pilot moves it, on a display as wide as they like.
 * @param boxY The height of the windows of the two columns
 */
export const unmovedPlace = (
  item: Item,
  scope: Scope,
  boxY = scope.restingBoxY,
): Place => {
  const { middleX, middleY, arrangement } = scope;
  const { spread } = arrangement;
  const { x, y } = homeOf(item, scope, boxY);

  return {
    x: middleX + (x - middleX) * spread,
    y: middleY + (y - middleY) * (isUnderHeading(item) ? spread : 1),
  };
};

/** Finds an item its place, by how the pilot has arranged the display. */
export const placeItem = (item: Item, scope: Scope): Placed => {
  const { arrangement, height } = scope;
  const own = arrangement.items[item] ?? PLAIN_ITEM;
  const down = arrangement.down + own.down;
  const isMoved = own.right !== 0 || down !== 0;
  const size = arrangement.text * own.size;

  if (!isMoved) {
    return { ...unmovedPlace(item, scope, scope.boxY), size, isMoved };
  }

  const { x, y } = unmovedPlace(item, scope);
  const place = { x: x + own.right * height, y: y + down * height };

  return { ...keepOnPicture(item, scope, place, size), size, isMoved };
};

/** What an item takes up on the picture at most. */
export const boxOf = (item: Item, scope: Scope): Box => {
  const { x, y, size } = placeItem(item, scope);
  const { left, right, top, bottom } = extentOf(item, scope);

  return {
    left: x + left * size,
    right: x + right * size,
    top: y + top * size,
    bottom: y + bottom * size,
  };
};

/** The same as it was made, for one that is not on the picture at all. */
export const restingBoxOf = (item: Item, scope: Scope): Box => {
  const { x, y } = homeOf(item, scope);
  const { left, right, top, bottom } = extentOf(item, scope);

  return { left: x + left, right: x + right, top: y + top, bottom: y + bottom };
};
