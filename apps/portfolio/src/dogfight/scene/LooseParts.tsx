import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use } from "react";
import { Group, type Mesh, type Object3D, type Vector3 } from "three";
import { type Falling, middleOf, type PieceName } from "../combat/Falling";
import type { Who } from "../combat/seats";
import type { Wreckage } from "../combat/Wreckage";
import type { JetLevel } from "@/quality";
import type { Theatre } from "../replay/Theatre";
import { copyStumps, copyWing, loadOutsideJet } from "./breakableJet";
import { coatOf } from "@/jet/Coat";
import { copyHull } from "./breakHull";
import { AT_ONCE } from "./frames";

/** One piece, drawn wherever it falls. */
class LoosePart extends Group {
  readonly who: Who;
  protected readonly _falling: Falling;

  /** @param parts In the jet's own frame */
  constructor(who: Who, falling: Falling, parts: readonly Mesh[]) {
    super();
    this.who = who;
    this._falling = falling;

    const held = new Group();

    held.position.copy(middleOf(falling.name)).negate();
    // The same piece of the other jet is drawn by the same
    held.add(...parts.map((part) => part.clone()));
    this.add(held);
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
  }
}

/** All that can come off some of the jets. */
class Parts extends Group {
  protected readonly _parts: readonly LoosePart[];

  constructor(jet: Object3D, { pieces }: Wreckage, whose: readonly Who[]) {
    super();

    const { body, nose } = copyHull(jet);
    const looks: Readonly<Record<PieceName, readonly Mesh[]>> = {
      body: [...body, ...copyStumps(jet)],
      nose,
      leftWing: copyWing(jet, "leftWing"),
      rightWing: copyWing(jet, "rightWing"),
    };

    this._parts = pieces
      .filter(({ who }) => whose.includes(who))
      .map(
        ({ who, falling }) => new LoosePart(who, falling, looks[falling.name]),
      );
    this.add(...this._parts);
  }

  /** @hot */
  follow(theatre: Theatre): void {
    for (const part of this._parts) {
      part.follow(theatre.shown.own.position);
      if (part.visible) coatOf(part).paint(theatre.paintOf(part.who));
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
