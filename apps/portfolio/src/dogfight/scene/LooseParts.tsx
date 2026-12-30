import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use } from "react";
import { Group, type Mesh, type Object3D, type Vector3 } from "three";
import { type Falling, middleOf, type PieceName } from "../combat/Falling";
import type { Who } from "../combat/seats";
import type { Wreckage } from "../combat/Wreckage";
import type { JetLevel } from "@/quality";
import type { Theatre } from "../replay/Theatre";
import { LOOSE_PIECES } from "../combat/pieces";
import { copyPiece, copyStumps, loadOutsideJet } from "./breakableJet";
import { isDrawnWithout, type TaggedPart, tagOf } from "./partTags";
import { coatOf } from "@/jet/Coat";
import { copyHull } from "./breakHull";
import { AT_ONCE } from "./frames";

/** One piece, drawn wherever it falls. */
class LoosePart extends Group {
  readonly who: Who;
  /** In the jet's own frame, as its coat needs it */
  readonly held = new Group();
  protected readonly _falling: Falling;
  /** What it may lack too, as the jet did when it left it */
  protected readonly _bits: readonly TaggedPart[];

  /** @param parts In the jet's own frame */
  constructor(who: Who, falling: Falling, parts: readonly Mesh[]) {
    super();
    this.who = who;
    this._falling = falling;

    // The same piece of the other jet is drawn by the same
    const own = parts.map((part) => part.clone());

    this._bits = own.flatMap((part) => {
      const comesOff = tagOf(part);

      return comesOff ? [{ part, comesOff }] : [];
    });
    this.held.position.copy(middleOf(falling.name)).negate();
    if (own.length > 0) this.held.add(...own);
    this.add(this.held);
    this.visible = false;
  }

  /**
   * @param eye What is at the middle of the picture
   * @hot
   */
  follow(eye: Vector3): void {
    const { isThere, position, attitude } = this._falling;

    this.visible = isThere;
    if (!isThere) return;

    this.position.subVectors(position, eye);
    this.quaternion.copy(attitude);
    for (const { part, comesOff } of this._bits) {
      part.visible = isDrawnWithout(comesOff, this._falling.lacks);
    }
  }
}

/** All that can come off some of the jets. */
class Parts extends Group {
  protected readonly _parts: readonly LoosePart[];

  constructor(jet: Object3D, { pieces }: Wreckage, whose: readonly Who[]) {
    super();

    const { body, nose } = copyHull(jet);
    const looks = new Map<PieceName, readonly Mesh[]>([
      ["body", [...body, ...copyStumps(jet)]],
      ["nose", nose],
      ...LOOSE_PIECES.map((name) => [name, copyPiece(jet, name)] as const),
    ]);

    this._parts = pieces
      .filter(({ who }) => whose.includes(who))
      .map(
        ({ who, falling }) =>
          new LoosePart(who, falling, looks.get(falling.name)!),
      );
    this.add(...this._parts);
  }

  /** @hot */
  follow(theatre: Theatre): void {
    for (const part of this._parts) {
      part.follow(theatre.shown.own.position);
      if (!part.visible) continue;

      const coat = coatOf(part.held);

      coat.paint(theatre.paintOf(part.who));
      coat.scar(theatre.scars.of(part.who));
    }
  }
}

type LoosePartsProps = {
  theatre: Theatre;
  whose: readonly Who[];
  /** How fine they are */
  level: JetLevel;
};

/** What broke off some of the jets, or is left of them, on its way down. */
export const LooseParts: FC<LoosePartsProps> = ({ theatre, whose, level }) => {
  const { scene } = use(loadOutsideJet(level));
  const parts = useInstance(
    () => new Parts(scene, theatre.wreckage, whose),
    [scene, theatre, whose],
  );

  useFrame(() => parts.follow(theatre), AT_ONCE);

  return <primitive object={parts} />;
};
