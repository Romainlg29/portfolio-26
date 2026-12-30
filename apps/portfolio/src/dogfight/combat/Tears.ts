import type { View } from "../net/messages";
import { isPieceGone, LOOSE_PIECES, type LoosePieceName } from "./pieces";

/** Something breaks off the visitor's own jet. */
export type Tear = Readonly<{
  /** The largest of what went at once */
  piece: LoosePieceName;
  /** On which side: -1 left, 1 right, and 0 in the middle */
  aside: -1 | 0 | 1;
}>;

const asideOf = (piece: LoosePieceName): Tear["aside"] => {
  if (piece.startsWith("left")) return -1;

  return piece.startsWith("right") ? 1 : 0;
};

/** Tells of each piece that the visitor's jet loses, as it goes. */
export class Tears {
  /** What is gone already. Null: nobody has said yet */
  protected _gone: ReadonlySet<LoosePieceName> | null = null;
  protected _fight: number | null = null;
  protected readonly _listeners = new Set<(tear: Tear) => void>();

  /** Calls back for each. Returns how to stop. */
  onTear(listener: (tear: Tear) => void): () => void {
    this._listeners.add(listener);

    return () => void this._listeners.delete(listener);
  }

  /** Takes in how the jet is by the last word of the server. */
  watch({ fight, you }: Pick<View, "fight" | "you">): void {
    // What was gone in another fight was of another jet
    const before = fight === this._fight ? this._gone : null;
    const gone = new Set(
      LOOSE_PIECES.filter((piece) => isPieceGone(piece, you)),
    );

    this._gone = gone;
    this._fight = fight;
    if (!before) return;

    // What hangs from another one comes after it
    const piece = LOOSE_PIECES.find(
      (name) => gone.has(name) && !before.has(name),
    );

    if (!piece) return;

    for (const listener of this._listeners) {
      listener({ piece, aside: asideOf(piece) });
    }
  }
}
