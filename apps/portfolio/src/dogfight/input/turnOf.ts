/** How far the wheel is turned: with Shift held, browsers call it sideways. */
export const turnOf = ({
  deltaX,
  deltaY,
  shiftKey,
}: Pick<WheelEvent, "deltaX" | "deltaY" | "shiftKey">): number =>
  shiftKey && deltaY === 0 ? deltaX : deltaY;
