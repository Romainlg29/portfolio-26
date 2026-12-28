import { slideThrottle } from "./throttleTrack";

type Thumb = { pointerId: number; y: number };

/** The thumb that has the throttle, and where both were as it came down. */
export class LeverGrip {
  private held: (Thumb & { from: number }) | null = null;

  /** The last thumb has it: the end of the one before may never be told. */
  take(thumb: Thumb, from: number): void {
    this.held = { ...thumb, from };
  }

  /** The throttle it is slid to, or null for a thumb that has not got it. */
  slide({ pointerId, y }: Thumb, lengthPixels: number): number | null {
    if (this.held?.pointerId !== pointerId) return null;

    return slideThrottle({
      from: this.held.from,
      upPixels: this.held.y - y,
      lengthPixels,
    });
  }

  leave(pointerId: number): void {
    if (this.held?.pointerId === pointerId) this.held = null;
  }
}
