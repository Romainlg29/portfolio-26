import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, use } from "react";
import { Group, type Mesh, type Object3D, type Vector3 } from "three";
import { useQuality } from "@/quality";
import { type Falling, middleOf, type PieceName } from "../combat/Falling";
import type { Wreckage } from "../combat/Wreckage";
import type { Theatre } from "../replay/Theatre";
import { copyStumps, copyWing, loadOutsideJet } from "./breakableJet";
import { copyHull } from "./breakHull";
import { AT_ONCE } from "./frames";

/** One piece, drawn wherever it falls. */
class LoosePart extends Group {
  protected readonly _falling: Falling;

  /** @param parts In the jet's own frame */
  constructor(falling: Falling, parts: readonly Mesh[]) {
    super();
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

/** All that can come off the two jets. */
class Parts extends Group {
  protected readonly _parts: readonly LoosePart[];

  constructor(jet: Object3D, { pieces }: Wreckage) {
    super();

    const { body, nose } = copyHull(jet);
    const looks: Readonly<Record<PieceName, readonly Mesh[]>> = {
      body: [...body, ...copyStumps(jet)],
      nose,
      leftWing: copyWing(jet, "leftWing"),
      rightWing: copyWing(jet, "rightWing"),
    };

    this._parts = pieces.map(
      ({ falling }) => new LoosePart(falling, looks[falling.name]),
    );
    this.add(...this._parts);
  }

  /** @hot */
  follow(eye: Vector3): void {
    for (const part of this._parts) part.follow(eye);
  }
}

/** What broke off the two jets, or is left of them, on its way down. */
export const LooseParts: FC<{ theatre: Theatre }> = ({ theatre }) => {
  const { finestJetLevel } = useQuality();
  const { scene } = use(loadOutsideJet(finestJetLevel));
  const parts = useInstance(
    () => new Parts(scene, theatre.wreckage),
    [scene, theatre],
  );

  useFrame(() => parts.follow(theatre.shown.own.position), AT_ONCE);

  return <primitive object={parts} />;
};
