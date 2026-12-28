/** What is read of the browser's events. */
type Finger = { timeStamp: number; clientX: number; clientY: number };
type Box = { left: number; top: number; right: number; bottom: number };
type Lift = Finger & {
  currentTarget: { getBoundingClientRect: () => Box };
};
type Click = { detail: number; timeStamp: number };

/** When the key was last touched, and if it still is. */
export type Touched = { at: number; isHeld: boolean };

/** A key that acts as it is pressed, or once the finger leaves it. */
export type PressAt = "down" | "lift";

/** A click this soon after a finger is that finger's, whatever it says. */
const SAME_PRESS_MILLISECONDS = 700;

const isOver = ({ clientX, clientY, currentTarget }: Lift): boolean => {
  const { left, top, right, bottom } = currentTarget.getBoundingClientRect();

  return (
    clientX >= left && clientX <= right && clientY >= top && clientY <= bottom
  );
};

/**
 * A press that works while the other thumb holds the stick: a second finger
 * makes no click. A keyboard's click says so by counting none.
 */
export const pressHandlers = (
  act: () => void,
  touched: Touched,
  pressAt: PressAt,
) => ({
  onPointerDown: ({ timeStamp }: Pick<Finger, "timeStamp">): void => {
    touched.at = timeStamp;
    touched.isHeld = true;
    if (pressAt === "down") act();
  },
  onPointerUp: (event: Lift): void => {
    const isPress = touched.isHeld && isOver(event);

    touched.at = event.timeStamp;
    touched.isHeld = false;
    if (pressAt === "lift" && isPress) act();
  },
  onPointerCancel: (): void => {
    touched.isHeld = false;
  },
  onClick: ({ detail, timeStamp }: Click): void => {
    if (detail === 0 && timeStamp - touched.at > SAME_PRESS_MILLISECONDS) act();
  },
});
