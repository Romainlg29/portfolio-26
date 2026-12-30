import {
  Box3,
  BufferGeometry,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Vector3,
} from "three";
import { type JetModel, loadFlyingJet, loadJet } from "@/jet/jetModels";
import type { JetLevel } from "@/quality";
import { meshesOf } from "@/scene/meshesOf";
import { once } from "@/scene/once";
import { finish, inSlices, type Steps } from "@/scene/steps";
import {
  isPieceGone,
  LOOSE_PIECES,
  type LoosePieceName,
  type Suffered,
} from "../combat/pieces";
import { breakGeometry, type Cut } from "./breakGeometry";
import {
  isDrawnWithout,
  isIn,
  type PartTag,
  tag,
  type TaggedPart,
  tagOf,
} from "./partTags";

const WINGS = ["leftWing", "rightWing"] as const;

type Wing = (typeof WINGS)[number];

/** What a wing loses before all of it goes. */
const BITS = {
  leftWing: ["leftTip", "leftEdge"],
  rightWing: ["rightTip", "rightEdge"],
} as const satisfies Record<Wing, readonly LoosePieceName[]>;

/**
 * How far out a wing breaks: between its two hardpoints, as the rules have it in
 * `crates/combat/src/airframe.rs`, and never along a straight line.
 */
const BREAKS_AT_METERS = 3.1;
const RAGGED_METERS = 0.3;
/** Its tip, with the split rudders. */
const TIP_AT_METERS = 4.95;
/**
 * Behind the elevon's hinge it breaks further in, so that the thin rib beside the
 * rudders goes too, and does not stick out by itself.
 */
const RIB_FROM_METERS = 4.6;
const RIB_LEANS_OVER_METERS = 0.4;
const RIB_METERS = 0.45;
/** Of the leading edge, from where to where, and how deep the bite is. */
const EDGE_FROM_METERS = 3.55;
const EDGE_TO_METERS = 4.7;
const EDGE_DEEP_METERS = 0.75;
/** Where the hinge of the flaps ahead of it runs: at the root, and how far back a metre. */
const HINGE_AT_METERS = -4.62;
const HINGE_SLOPE = 1.51;
/** Along the jet, where the cone over the radar ends. */
const RADOME_AT_METERS = -7.6;
const RADOME_RAGGED_METERS = 0.12;
/** Peaks a metre along the wing's root. */
const TEETH = 1.3;

/** The metal inside, which was never painted. */
const TORN = new MeshBasicMaterial({
  name: "Torn_Metal",
  color: 0x0d0c0c,
  side: DoubleSide,
});

/** The panels that fall by themselves, by what the model hangs them from. */
const PANELS: readonly (readonly [RegExp, LoosePieceName])[] = [
  [/_Elevon_Outer_L$/, "leftElevon"],
  [/_Elevon_Outer_R$/, "rightElevon"],
  [/_Elevon_Inner_L$/, "leftInnerElevon"],
  [/_Elevon_Inner_R$/, "rightInnerElevon"],
  [/_DragRudder_(?:Upper|Lower)_L$/, "leftRudder"],
  [/_DragRudder_(?:Upper|Lower)_R$/, "rightRudder"],
];

const zigzag = (along: number): number =>
  Math.abs(((((along * TEETH) % 2) + 2) % 2) - 1) - 0.5;

/** How far a torn line strays from a straight one, metres. */
const strayAt = (along: number): number =>
  (zigzag(along) + zigzag(along * 2.7) * 0.4) * RAGGED_METERS;

const sideOf = (wing: Wing): number => (wing === "leftWing" ? -1 : 1);

const cutOf = (wing: Wing): Cut => {
  const side = sideOf(wing);

  return ({ x, z }) => x * side - BREAKS_AT_METERS - strayAt(z);
};

const cutTipOf = (wing: Wing): Cut => {
  const side = sideOf(wing);

  return ({ x, z }) =>
    x * side -
    TIP_AT_METERS -
    strayAt(z + 0.4) +
    Math.min(Math.max((z - RIB_FROM_METERS) / RIB_LEANS_OVER_METERS, 0), 1) *
      RIB_METERS;
};

const cutEdgeOf = (wing: Wing): Cut => {
  const side = sideOf(wing);

  return ({ x, z }) => {
    const out = x * side;
    const hinge = HINGE_AT_METERS + out * HINGE_SLOPE;

    return Math.min(
      hinge + EDGE_DEEP_METERS + strayAt(out * 2.3) - z,
      out - EDGE_FROM_METERS - strayAt(z) * 0.5,
      EDGE_TO_METERS - out - strayAt(z * 1.4) * 0.5,
    );
  };
};

const cutRadome: Cut = ({ x, y, z }) =>
  RADOME_AT_METERS -
  z +
  (Math.sin(x * 14 + y * 5) + Math.sin(x * 31 - y * 23) * 0.6) *
    RADOME_RAGGED_METERS;

/** Closes a torn end: every piece of its rim with their middle. */
export const createLid = (rim: readonly Vector3[]): Mesh => {
  const middle = new Box3().setFromPoints([...rim]).getCenter(new Vector3());
  const corners: Vector3[] = [];

  for (let i = 0; i < rim.length; i += 2) {
    corners.push(rim[i]!, rim[i + 1]!, middle);
  }

  return new Mesh(new BufferGeometry().setFromPoints(corners), TORN);
};

/** What the model itself says of a part. */
const isDrawn = ({ userData }: Object3D): boolean =>
  (userData as { visible_default?: boolean }).visible_default !== false;

/** Some of a mesh, beside it. */
const createBeside = (
  mesh: Mesh,
  geometry: BufferGeometry,
  comesOff: PartTag & { piece: LoosePieceName },
): Mesh => {
  const { name, material, position, quaternion, scale, userData } = mesh;
  const part = new Mesh(geometry, material);

  part.name = `${name}_${comesOff.piece}`;
  part.position.copy(position);
  part.quaternion.copy(quaternion);
  part.scale.copy(scale);
  part.userData = { ...userData };
  tag(part, comesOff);
  mesh.parent!.add(part);

  return part;
};

/** What is torn, and where that leaves an open end. */
type Tear = {
  root: Object3D;
  toRoot: Matrix4;
  rims: Map<LoosePieceName, Vector3[]>;
};

/** A control surface is thin, and moves: only what is fixed has an end. */
const openEnd = (
  { root, rims }: Tear,
  mesh: Mesh,
  piece: LoosePieceName,
  rim: readonly Vector3[],
): void => {
  if (mesh.parent === root) {
    rims.set(piece, [...(rims.get(piece) ?? []), ...rim]);
  }
};

const placedIn = ({ toRoot }: Tear, mesh: Mesh): Matrix4 =>
  new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);

/** Whether a mesh that a cut leaves whole is on its far side. */
const isBeyond = (mesh: Mesh, placed: Matrix4, cut: Cut): boolean => {
  mesh.geometry.computeBoundingBox();

  const box = mesh.geometry.boundingBox!.clone().applyMatrix4(placed);

  return cut(box.getCenter(new Vector3())) > 0;
};

/**
 * Takes off a mesh what goes with a piece.
 * @returns That part of it, which looks as it did
 */
const breakMesh = (
  tear: Tear,
  mesh: Mesh,
  piece: LoosePieceName,
  cut: Cut,
): Mesh | null => {
  const placed = placedIn(tear, mesh);
  const halves = breakGeometry(mesh.geometry, placed, cut);
  const comesOff = { piece, role: "whole", unless: [piece] } as const;

  if (!halves) {
    // Not cut: all of it is on one side
    if (!isBeyond(mesh, placed, cut)) return null;

    tag(mesh, comesOff);

    return mesh;
  }

  mesh.geometry = halves.kept;
  openEnd(tear, mesh, piece, halves.rim);

  return createBeside(mesh, halves.broken, comesOff);
};

/**
 * Makes what a wing's mesh is once bits of it are gone. As long as none is, it is
 * drawn as one.
 */
const breakIntoBits = (tear: Tear, mesh: Mesh, wing: Wing): void => {
  const placed = placedIn(tear, mesh);
  const cuts = [cutTipOf(wing), cutEdgeOf(wing)];
  const bits: [LoosePieceName, BufferGeometry][] = [];
  let left = mesh.geometry;

  for (const [index, bit] of BITS[wing].entries()) {
    const halves = breakGeometry(left, placed, cuts[index]!);

    if (halves) {
      openEnd(tear, mesh, bit, halves.rim);
      bits.push([bit, halves.broken]);
      left = halves.kept;
    } else if (bits.length === 0 && isBeyond(mesh, placed, cuts[index]!)) {
      tag(mesh, { piece: bit, role: "whole", unless: [wing, bit] });

      return;
    }
  }
  if (bits.length === 0) return;

  const torn = bits.map(([bit]) => bit);

  tag(mesh, { piece: wing, role: "whole", unless: [wing, ...torn] });
  createBeside(mesh, left, {
    piece: wing,
    role: "bit",
    unless: [wing],
    onlyIf: torn,
  });
  for (const [bit, geometry] of bits) {
    createBeside(mesh, geometry, {
      piece: bit,
      role: "bit",
      unless: [wing, bit],
      onlyIf: torn.filter((other) => other !== bit),
    });
  }
};

/** Petals and what the pilot holds are nowhere near, and bound to bones. */
const isRigid = (mesh: Mesh): boolean =>
  !("isSkinnedMesh" in mesh || "isInstancedMesh" in mesh);

/** Whether a mesh may have some of a piece: cutting all the others takes long. */
const reaches = (tear: Tear, mesh: Mesh, piece: Wing | "radome"): boolean => {
  mesh.geometry.computeBoundingBox();

  const { min, max } = mesh.geometry
    .boundingBox!.clone()
    .applyMatrix4(placedIn(tear, mesh));

  if (piece === "radome") return min.z <= RADOME_AT_METERS;

  return (
    (piece === "leftWing" ? -min.x : max.x) >= BREAKS_AT_METERS - RAGGED_METERS
  );
};

const closeEnds = ({ root, rims }: Tear): void => {
  for (const [piece, rim] of rims) {
    if (rim.length === 0) continue;

    const lid = createLid(rim);
    const wing = WINGS.find((name) => name !== piece && isIn(piece, name));

    lid.name = `AIRFRAME_Stump_${piece}`;
    lid.visible = false;
    tag(lid, {
      piece,
      role: "lid",
      unless: wing ? [wing] : [],
      onlyIf: [piece],
    });
    root.add(lid);
  }
};

/** Has a control's panels be gone when they are, whatever they hang from. */
const tagPanels = (root: Object3D): void => {
  for (const mesh of meshesOf(root)) {
    for (let node: Object3D | null = mesh; node; node = node.parent) {
      const { name } = node;
      const panel = PANELS.find(([pattern]) => pattern.test(name))?.[1];

      if (!panel) continue;

      const { unless, ...known } = tagOf(mesh) ?? { role: "whole", unless: [] };

      tag(mesh, { ...known, panel, unless: [...unless, panel] });
      break;
    }
  }
};

/** Does what `breakWings` does, a part a step. */
const breakingWings = function* (root: Object3D): Steps<void> {
  root.updateWorldMatrix(true, true);

  const tear: Tear = {
    root,
    toRoot: root.matrixWorld.clone().invert(),
    rims: new Map(),
  };
  const rigid = meshesOf(root).filter((mesh) => isRigid(mesh));

  for (const mesh of rigid) {
    if (mesh.parent === root && reaches(tear, mesh, "radome")) {
      breakMesh(tear, mesh, "radome", cutRadome);
    }
    for (const wing of WINGS) {
      if (tagOf(mesh) || !reaches(tear, mesh, wing)) continue;

      const broken = breakMesh(tear, mesh, wing, cutOf(wing));

      broken?.updateWorldMatrix(false, false);
      yield;
      if (broken) breakIntoBits(tear, broken, wing);
      yield;
    }
  }
  tagPanels(root);
  closeEnds(tear);
  root.updateWorldMatrix(false, true);
};

/** Has all that can come off a model be parts of their own, which look as before. */
export const breakWings = (root: Object3D): void => finish(breakingWings(root));

const levels = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(async (): Promise<JetModel> => {
    const model = await loadJet(level);

    await inSlices(breakingWings(model.scene));

    return model;
  }),
);

/** A jet whose wings can come off, loaded once. */
export const loadBreakableJet = (level: JetLevel): Promise<JetModel> =>
  levels[level]!();

const outsides = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(async (): Promise<JetModel> => {
    const model = await loadFlyingJet(level);

    await inSlices(breakingWings(model.scene));

    return model;
  }),
);

/**
 * The jet that others are seen as: as fine as the pilot's own, with its gear
 * folded away. To be copied, not shown.
 */
export const loadOutsideJet = (level: JetLevel): Promise<JetModel> =>
  outsides[level]!();

/** Shows and hides what a jet has lost. */
export class WingParts {
  protected readonly _parts: readonly TaggedPart[];
  protected readonly _gone = new Set<LoosePieceName>();

  constructor(root: Object3D) {
    this._parts = meshesOf(root).flatMap((mesh) => {
      const comesOff = tagOf(mesh);

      return comesOff && isDrawn(mesh) ? [{ part: mesh, comesOff }] : [];
    });
  }

  /**
   * To be called each frame: a bay that opens shows all of the jet again.
   * @hot
   */
  show(suffered: Suffered): void {
    for (const name of LOOSE_PIECES) {
      if (isPieceGone(name, suffered)) this._gone.add(name);
      else this._gone.delete(name);
    }
    for (const { part, comesOff } of this._parts) {
      part.visible = isDrawnWithout(comesOff, this._gone);
    }
  }
}

/** A part by itself, in the jet's own frame, sharing all that it is drawn by. */
export const copyMesh = (root: Object3D, mesh: Mesh): Mesh => {
  const copy = new Mesh(mesh.geometry, mesh.material);
  const comesOff = tagOf(mesh);

  if (comesOff) tag(copy, comesOff);
  root.matrixWorld
    .clone()
    .invert()
    .multiply(mesh.matrixWorld)
    .decompose(copy.position, copy.quaternion, copy.scale);

  return copy;
};

/** Always drawn, but for what it had lost before. */
const freed = (part: Mesh, comesOff: PartTag): Mesh => {
  tag(part, { ...comesOff, onlyIf: undefined });

  return part;
};

const isWing = (piece: LoosePieceName | undefined): piece is Wing =>
  WINGS.some((wing) => wing === piece);

/** Whether a part goes with a wing, or closes its stump. */
export const isOfWing = (part: Object3D): boolean => {
  const piece = tagOf(part)?.piece;

  return WINGS.some((wing) => isIn(piece, wing));
};

/** What closes a hull where its wings were. */
export const copyStumps = (root: Object3D): Mesh[] =>
  meshesOf(root).flatMap((mesh) => {
    const comesOff = tagOf(mesh);

    return comesOff?.role === "lid" && isWing(comesOff.piece)
      ? [freed(copyMesh(root, mesh), comesOff)]
      : [];
  });

/**
 * A piece by itself, in the jet's own frame, sharing all that it is drawn by. It
 * has its own bits, which are drawn by what it `lacks`.
 */
export const copyPiece = (root: Object3D, piece: LoosePieceName): Mesh[] =>
  meshesOf(root).flatMap((mesh) => {
    const comesOff = tagOf(mesh);

    if (!comesOff || !isDrawn(mesh)) return [];
    if (comesOff.panel === piece) return [copyMesh(root, mesh)];
    if (!isIn(comesOff.piece, piece)) return [];

    const copy = copyMesh(root, mesh);
    const isOwnLid = comesOff.piece === piece && comesOff.role === "lid";

    // A wing is drawn as one or in bits, and a bit of it is all that there is
    return [isWing(piece) && !isOwnLid ? copy : freed(copy, comesOff)];
  });
