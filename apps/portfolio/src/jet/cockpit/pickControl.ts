import { type Box3, type Camera, type Object3D, Vector3 } from "three";

/** What a control covers of the window, in CSS pixels. */
export type ScreenBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export type Pickable<Id> = { id: Id; box: ScreenBox };

const corner = new Vector3();
const CORNERS = 8;

/**
 * What a box of the scene covers of the window.
 * @returns Null when some of it is behind the eye
 */
export const boxOnScreen = (
  box: Box3,
  node: Object3D,
  camera: Camera,
  { width, height }: { width: number; height: number },
): ScreenBox | null => {
  const onScreen = {
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity,
  };

  for (let i = 0; i < CORNERS; i += 1) {
    corner
      .set(
        i % 2 === 0 ? box.min.x : box.max.x,
        i % 4 < 2 ? box.min.y : box.max.y,
        i < 4 ? box.min.z : box.max.z,
      )
      .applyMatrix4(node.matrixWorld)
      .applyMatrix4(camera.matrixWorldInverse);
    // Not by its depth: in a fight that runs the other way
    if (corner.z >= 0) return null;

    corner.applyMatrix4(camera.projectionMatrix);

    const x = ((corner.x + 1) / 2) * width;
    const y = ((1 - corner.y) / 2) * height;

    onScreen.left = Math.min(onScreen.left, x);
    onScreen.right = Math.max(onScreen.right, x);
    onScreen.top = Math.min(onScreen.top, y);
    onScreen.bottom = Math.max(onScreen.bottom, y);
  }

  return onScreen;
};

/** Widens a box until a finger, or a pointer, can be sure to hit it. */
const atLeast = (box: ScreenBox, sizePixels: number): ScreenBox => {
  const across = Math.max((sizePixels - (box.right - box.left)) / 2, 0);
  const down = Math.max((sizePixels - (box.bottom - box.top)) / 2, 0);

  return {
    left: box.left - across,
    right: box.right + across,
    top: box.top - down,
    bottom: box.bottom + down,
  };
};

const holds = (box: ScreenBox, x: number, y: number): boolean =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

const areaOf = ({ left, top, right, bottom }: ScreenBox): number =>
  (right - left) * (bottom - top);

/** How far a point is from a box's middle, squared: 1 at the middle of a side. */
const offMiddle = (
  { left, top, right, bottom }: ScreenBox,
  x: number,
  y: number,
): number =>
  ((x * 2 - left - right) / (right - left)) ** 2 +
  ((y * 2 - top - bottom) / (bottom - top)) ** 2;

/**
 * What is right under a point: the smallest, being on top of the others, and
 * of neighbours as large as each other the one whose middle is nearer.
 */
export const pickUnder = <Id>(
  pickables: readonly Pickable<Id>[],
  x: number,
  y: number,
): Id | null => {
  let found: Id | null = null;
  let least = Infinity;

  for (const { id, box } of pickables) {
    if (!holds(box, x, y)) continue;

    const size = areaOf(box) * (1 + offMiddle(box, x, y));

    if (size < least) {
      found = id;
      least = size;
    }
  }

  return found;
};

/** The nearest control whose widened box holds a point. */
export const pickNear = <Id>(
  pickables: readonly Pickable<Id>[],
  x: number,
  y: number,
  sizePixels: number,
): Id | null => {
  let found: Id | null = null;
  let nearest = Infinity;

  for (const { id, box } of pickables) {
    if (!holds(atLeast(box, sizePixels), x, y)) continue;

    const away = Math.hypot(
      (box.left + box.right) / 2 - x,
      (box.top + box.bottom) / 2 - y,
    );

    if (away < nearest) {
      found = id;
      nearest = away;
    }
  }

  return found;
};
