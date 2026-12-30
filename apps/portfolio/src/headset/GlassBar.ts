import { GlassBoard } from "./GlassBoard";
import { BAR_HEIGHT, type GlassGroup, layBar, saidBy } from "./glassKeys";

/** A bar of glass with some keys that a hand presses. */
export class GlassBar extends GlassBoard {
  /** @param width As long as it can ever be, in millimetres a metre away */
  constructor(width: number, hangsBy = 0.5) {
    super({ width, height: BAR_HEIGHT, hangsBy });
  }

  /** Has other keys. Without any it is gone. */
  say(groups: readonly GlassGroup[]): void {
    this.show(saidBy(groups), () =>
      layBar(this._context, groups, this.size.width),
    );
  }
}
