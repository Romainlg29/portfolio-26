/** A thumb that rests before it steers stays down longer than this. */
const TAP_MILLISECONDS = 250;
/** Just after it steered it comes down to steer again. */
const STEERED_MILLISECONDS = 1200;

type Tap = {
  /** When the thumb came down, and when it was lifted */
  downAt: number;
  upAt: number;
  /** When the stick was last held over, or null if it was not yet */
  steeredAt: number | null;
};

/**
 * Whether a thumb that came and went in the stick's place was meant for the
 * cockpit under it, and not for the stick.
 */
export const isMeantTap = ({ downAt, upAt, steeredAt }: Tap): boolean =>
  upAt - downAt <= TAP_MILLISECONDS &&
  (steeredAt === null || downAt - steeredAt > STEERED_MILLISECONDS);
