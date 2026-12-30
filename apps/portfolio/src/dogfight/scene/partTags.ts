import type { Object3D } from "three";
import { holderOf, type LoosePieceName } from "../combat/pieces";

/** When a part of a jet that comes apart is drawn. */
export type PartTag = Readonly<{
  /** The smallest piece that it falls with. None: the body's */
  piece?: LoosePieceName;
  /** A control's panel falls by itself too */
  panel?: LoosePieceName;
  /** All of a mesh, a bit of one that is whole elsewhere, or a torn end */
  role: "whole" | "bit" | "lid";
  /** Not drawn once any of these is gone */
  unless: readonly LoosePieceName[];
  /** Drawn only once any of these is gone */
  onlyIf?: readonly LoosePieceName[] | undefined;
}>;

/** It is with what else the model says of a part. */
type Tagged = { comesOff?: PartTag };

export const tagOf = ({ userData }: Object3D): PartTag | undefined =>
  (userData as Tagged).comesOff;

export const tag = (part: Object3D, comesOff: PartTag): void => {
  part.userData = { ...part.userData, comesOff } satisfies Tagged;
};

export type TaggedPart = Readonly<{ part: Object3D; comesOff: PartTag }>;

/** @hot */
const isAnyOf = (
  names: readonly LoosePieceName[],
  gone: ReadonlySet<LoosePieceName>,
): boolean => {
  for (const name of names) if (gone.has(name)) return true;

  return false;
};

/** @hot */
export const isDrawnWithout = (
  { unless, onlyIf }: PartTag,
  gone: ReadonlySet<LoosePieceName>,
): boolean =>
  !isAnyOf(unless, gone) && (onlyIf === undefined || isAnyOf(onlyIf, gone));

/** Whether a piece is another one, or hangs from it. */
export const isIn = (
  piece: LoosePieceName | undefined,
  whole: LoosePieceName,
): boolean =>
  piece !== undefined && (piece === whole || isIn(holderOf(piece), whole));
