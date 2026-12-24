/* oxlint-disable typescript/no-deprecated -- R3F 9 still tells the time with it */
import { Clock } from "three";

const LONGEST_FRAME_SECONDS = 0.05;

/**
 * A clock whose frames are never long. Drawing on demand, the first frame
 * after a pause would otherwise last the whole pause, and everything that
 * moves would jump to its end.
 */
class SteadyClock extends Clock {
  override getDelta(): number {
    return Math.min(super.getDelta(), LONGEST_FRAME_SECONDS);
  }
}

export const createSteadyClock = (): Clock => new SteadyClock();
