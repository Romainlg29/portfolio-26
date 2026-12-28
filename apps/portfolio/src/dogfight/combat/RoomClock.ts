import type { Room } from "../net/messages";
import { useDogfight } from "./useDogfight";

const LOOKS_MILLISECONDS = 250;

/**
 * Counts down to the fight of a room. The server tells the time only when
 * somebody comes or goes.
 */
export class RoomClock {
  protected _timer: ReturnType<typeof setInterval> | undefined;

  /** Goes by what the server has just said of the room. */
  follow({ startsInSeconds }: Room): void {
    this.stop();
    if (startsInSeconds === null) return;

    // By the clock: the timer of a page out of sight is slowed down
    const start = performance.now() + startsInSeconds * 1000;

    this._timer = setInterval(() => this._show(start), LOOKS_MILLISECONDS);
  }

  stop(): void {
    clearInterval(this._timer);
  }

  protected _show(start: number): void {
    const { room } = useDogfight.getState();

    if (!room) {
      this.stop();

      return;
    }

    const left = Math.ceil((start - performance.now()) / 1000);
    const startsInSeconds = Math.max(left, 0);

    if (startsInSeconds === room.startsInSeconds) return;

    useDogfight.setState({ room: { ...room, startsInSeconds } });
  }
}
