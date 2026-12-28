import { Falling, type PieceName, PIECES } from "./Falling";
import { isLost } from "./parts";
import type { ShownFight, ShownJet } from "./ShownFight";
import type { GroundHeight } from "./wreckOf";

export const JETS = ["own", "foe"] as const;

export type Who = (typeof JETS)[number];

/** One piece of one of the jets. */
export type Piece = {
  readonly who: Who;
  readonly falling: Falling;
  /** Whether the jet was last seen with it. Null: it has not been seen */
  wasThere: boolean | null;
};

/** Only a wing can be lost by a jet that flies on. */
const isWing = (name: PieceName): name is "leftWing" | "rightWing" =>
  name === "leftWing" || name === "rightWing";

/**
 * All that broke off the two jets, and falls: a wing that was shot off, or
 * every piece of a jet that blew up.
 */
export class Wreckage {
  readonly pieces: readonly Piece[] = JETS.flatMap((who) =>
    PIECES.map((name) => ({ who, falling: new Falling(name), wasThere: null })),
  );

  protected readonly _groundHeight: GroundHeight;
  protected readonly _onLand: (falling: Falling) => void;

  /** @param onLand Called as a piece comes down, on the ground or the sea */
  constructor(groundHeight: GroundHeight, onLand: (falling: Falling) => void) {
    this._groundHeight = groundHeight;
    this._onLand = onLand;
  }

  /** What is left of a jet comes down in pieces. */
  breakUp(who: Who, jet: Readonly<ShownJet>): void {
    for (const piece of this.pieces) {
      const { falling } = piece;

      if (piece.who !== who) continue;

      piece.wasThere = null;
      // What it had lost before is on its way down already
      if (isWing(falling.name) && isLost(jet.airframe, falling.name)) continue;

      falling.blowOff(jet, this._groundHeight);
    }
  }

  /** What fell is not of the moment that is shown next. */
  clear(): void {
    for (const piece of this.pieces) {
      piece.falling.vanish();
      piece.wasThere = null;
    }
  }

  /** @hot */
  advance(shown: ShownFight, seconds: number): void {
    for (const piece of this.pieces) {
      this._watch(piece, shown[piece.who]);
      if (piece.falling.advance(seconds, this._groundHeight)) {
        this._onLand(piece.falling);
      }
    }
  }

  /**
   * Sees a wing go.
   * @hot
   */
  protected _watch(piece: Piece, jet: ShownJet): void {
    const { falling, wasThere } = piece;

    if (!isWing(falling.name)) return;
    if (!jet.isSeen) {
      piece.wasThere = null;

      return;
    }

    const isThere = !isLost(jet.airframe, falling.name);

    if (!isThere && wasThere === true) falling.breakOff(jet, false);
    piece.wasThere = isThere;
  }
}
