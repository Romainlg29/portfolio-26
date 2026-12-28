type Touching = Pick<PointerEvent, "pointerType" | "buttons">;

/**
 * Past this many pixels a touch is a drag. A finger rolls, and a headset's ray
 * trembles as its trigger is pulled: Chrome too takes as much for a tap.
 */
export const TOUCH_DRAG_PIXELS = 15;

/**
 * Whether a finger is down on the glass. A headset's ray is a touch too, and
 * unlike a finger it hovers: it moves with nothing pressed.
 */
export const isTouchDown = ({ pointerType, buttons }: Touching): boolean =>
  pointerType === "touch" && buttons !== 0;
