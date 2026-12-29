import type { PictureScale } from "@/quality/PictureScale";
import type { Extras } from "./Extras";

/**
 * What of a picture is given up first while frames are late, and what comes first
 * while they are not. A picture finer than the first gives that up, then the extras
 * go, and only then is it coarser than at first. It comes back the other way round.
 */
export class Upkeep {
  readonly extras: Extras;
  readonly picture: PictureScale;

  constructor(extras: Extras, picture: PictureScale) {
    this.extras = extras;
    this.picture = picture;
  }

  /**
   * Takes in how long a frame took.
   * @returns Whether something is to be drawn otherwise now
   * @hot
   */
  add(milliseconds: number): boolean {
    const { extras, picture } = this;

    if (picture.isRaised) return picture.add(milliseconds);
    if (extras.add(milliseconds, !picture.isLowered)) return true;

    const isBare = extras.level === 0;

    return (isBare || extras.isSettled) && picture.add(milliseconds, isBare);
  }
}
