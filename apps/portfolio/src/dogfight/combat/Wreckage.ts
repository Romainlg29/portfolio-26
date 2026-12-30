import { Falling, type PieceName, PIECES } from "./Falling";
import {
  holderOf,
  isPieceGone,
  LOOSE_PIECES,
  type LoosePieceName,
} from "./pieces";
import { SEATS, type Who } from "./seats";
import { jetOf, type ShownFight, type ShownJet } from "./ShownFight";
import type { GroundHeight } from "./wreckOf";

/** One piece of one of the jets. */
export type Piece = {
  readonly who: Who;
  readonly falling: Falling;
  /** Whether the jet was last seen with it. Null: it has not been seen */
  wasThere: boolean | null;
};

/** Whether a jet can lose it and fly on. */
const canComeOff = (name: PieceName): name is LoosePieceName =>
  name !== "body" && name !== "nose";

/** What a jet that blows up breaks into: the rest goes down with these. */
const LARGE: ReadonlySet<PieceName> = new Set([
  "body",
  "nose",
  "leftWing",
  "rightWing",
]);

/**
 * All that broke off the jets, and falls: a wing or a bit of it that was
 * shot off, or every piece of a jet that blew up.
 */
export class Wreckage {
  readonly pieces: readonly Piece[] = SEATS.flatMap((who) =>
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
      if (!LARGE.has(falling.name)) continue;
      // What it had lost before is on its way down already
      if (canComeOff(falling.name) && isPieceGone(falling.name, jet)) continue;

      falling.lacks = new Set(
        LOOSE_PIECES.filter((name) => isPieceGone(name, jet)),
      );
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
      this._watch(piece, jetOf(shown, piece.who));
      if (piece.falling.advance(seconds, this._groundHeight)) {
        this._onLand(piece.falling);
      }
    }
  }

  /**
   * Sees a piece go.
   * @hot
   */
  protected _watch(piece: Piece, jet: ShownJet): void {
    const { falling, wasThere } = piece;

    if (!canComeOff(falling.name)) return;
    if (!jet.isSeen) {
      piece.wasThere = null;

      return;
    }

    const isThere = !isPieceGone(falling.name, jet);

    if (!isThere && wasThere === true) this._breakOff(piece, falling.name, jet);
    piece.wasThere = isThere;
  }

  protected _breakOff(
    { who, falling }: Piece,
    name: LoosePieceName,
    jet: ShownJet,
  ): void {
    const holder = holderOf(name);

    // It is on its way down with what it hangs from
    if (holder && isPieceGone(holder, jet)) return;

    // Of this frame's losses, those go along with it: they are watched after it
    falling.lacks = new Set(
      LOOSE_PIECES.filter((other) =>
        this.pieces.some(
          (piece) =>
            piece.who === who &&
            piece.falling.name === other &&
            piece.wasThere === false,
        ),
      ),
    );
    falling.breakOff(jet, false);
  }
}
