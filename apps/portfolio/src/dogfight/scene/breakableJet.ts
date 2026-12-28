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
import { type Airframe, isLost } from "../combat/parts";
import { breakGeometry, type Cut } from "./breakGeometry";

export const WINGS = ["leftWing", "rightWing"] as const;

export type Wing = (typeof WINGS)[number];

/**
 * How far out a wing breaks: between its two hardpoints, as the rules have it in
 * `crates/combat/src/airframe.rs`, and never along a straight line.
 */
const BREAKS_AT_METERS = 3.1;
const RAGGED_METERS = 0.3;
/** Peaks a metre along the wing's root. */
const TEETH = 1.3;

/** The metal inside, which was never painted. */
const TORN = new MeshBasicMaterial({
  name: "Torn_Metal",
  color: 0x0d0c0c,
  side: DoubleSide,
});

/** Which wing a mesh goes with, or which one's stump it closes. */
type BrokenPart = { wing?: Wing; stumpOf?: Wing };

const zigzag = (along: number): number =>
  Math.abs(((((along * TEETH) % 2) + 2) % 2) - 1) - 0.5;

const cutOf = (wing: Wing): Cut => {
  const side = wing === "leftWing" ? -1 : 1;

  return ({ x, z }) =>
    x * side -
    BREAKS_AT_METERS -
    (zigzag(z) + zigzag(z * 2.7) * 0.4) * RAGGED_METERS;
};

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

/** The outer half of a mesh, beside it. */
const createBroken = (
  { name, material, position, quaternion, scale, userData }: Mesh,
  geometry: BufferGeometry,
  wing: Wing,
): Mesh => {
  const broken = new Mesh(geometry, material);

  broken.name = `${name}_${wing}`;
  broken.position.copy(position);
  broken.quaternion.copy(quaternion);
  broken.scale.copy(scale);
  broken.userData = { ...userData, wing } satisfies BrokenPart;

  return broken;
};

/** Takes off a mesh what is of a wing. Returns the rim of the tear. */
const breakMesh = (
  mesh: Mesh,
  toRoot: Matrix4,
  wing: Wing,
): readonly Vector3[] => {
  const cut = cutOf(wing);
  const placed = new Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);

  mesh.geometry.computeBoundingBox();

  const box = mesh.geometry.boundingBox!.clone().applyMatrix4(placed);
  const reach = wing === "leftWing" ? -box.min.x : box.max.x;

  if (reach < BREAKS_AT_METERS - RAGGED_METERS) return [];

  const halves = breakGeometry(mesh.geometry, placed, cut);

  if (!halves) {
    // Not cut: all of it is on one side
    if (cut(box.getCenter(new Vector3())) > 0) mesh.userData.wing = wing;

    return [];
  }

  mesh.parent!.add(createBroken(mesh, halves.broken, wing));
  mesh.geometry = halves.kept;

  return halves.rim;
};

/** Petals and what the pilot holds are nowhere near, and bound to bones. */
const isRigid = (mesh: Mesh): boolean =>
  !("isSkinnedMesh" in mesh || "isInstancedMesh" in mesh);

const breakWing = (root: Object3D, wing: Wing): void => {
  const toRoot = root.matrixWorld.clone().invert();
  const rim: Vector3[] = [];

  for (const mesh of meshesOf(root).filter((part) => isRigid(part))) {
    const torn = breakMesh(mesh, toRoot, wing);

    // A control surface is thin, and moves: only the wing itself has an end
    if (mesh.parent === root) rim.push(...torn);
  }

  if (rim.length === 0) return;

  const lid = createLid(rim);

  lid.name = `AIRFRAME_Stump_${wing}`;
  lid.userData = { stumpOf: wing } satisfies BrokenPart;
  lid.visible = false;
  root.add(lid);
};

/** Has both wings of a model be parts of their own, which look as before. */
export const breakWings = (root: Object3D): void => {
  root.updateWorldMatrix(true, true);
  for (const wing of WINGS) {
    breakWing(root, wing);
    root.updateWorldMatrix(false, true);
  }
};

const levels = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(async (): Promise<JetModel> => {
    const model = await loadJet(level);

    breakWings(model.scene);

    return model;
  }),
);

/** A jet whose wings can come off, loaded once. */
export const loadBreakableJet = (level: JetLevel): Promise<JetModel> =>
  levels[level]!();

const outsides = ([0, 1, 2, 3, 4] as const).map((level) =>
  once(async (): Promise<JetModel> => {
    const model = await loadFlyingJet(level);

    breakWings(model.scene);

    return model;
  }),
);

/**
 * The jet that others are seen as: as fine as the pilot's own, with its gear
 * folded away. To be copied, not shown.
 */
export const loadOutsideJet = (level: JetLevel): Promise<JetModel> =>
  outsides[level]!();

const partOf = ({ userData }: Object3D): BrokenPart => userData as BrokenPart;

/** The parts that go with a wing, or close its stump. */
const partsOf = (root: Object3D, isWanted: (wing: Wing) => boolean): Mesh[] =>
  meshesOf(root).filter((mesh) => {
    const { wing, stumpOf = wing } = partOf(mesh);

    return stumpOf !== undefined && isWanted(stumpOf) && isDrawn(mesh);
  });

/** Shows and hides what a jet has lost. */
export class WingParts {
  protected readonly _parts: Readonly<Record<Wing, readonly Mesh[]>>;
  /** What is shown just now. Null: nobody has said yet */
  protected readonly _isLost: Record<Wing, boolean | null> = {
    leftWing: null,
    rightWing: null,
  };

  constructor(root: Object3D) {
    this._parts = {
      leftWing: partsOf(root, (wing) => wing === "leftWing"),
      rightWing: partsOf(root, (wing) => wing === "rightWing"),
    };
  }

  /** @hot */
  show(airframe: Airframe): void {
    for (const wing of WINGS) {
      const isGone = isLost(airframe, wing);

      if (isGone === this._isLost[wing]) continue;

      this._isLost[wing] = isGone;
      for (const part of this._parts[wing]) {
        part.visible = partOf(part).wing === undefined ? isGone : !isGone;
      }
    }
  }
}

/** Whether a part goes with a wing, or closes its stump. */
export const isOfWing = (part: Object3D): boolean => {
  const { wing, stumpOf } = partOf(part);

  return wing !== undefined || stumpOf !== undefined;
};

/** A part by itself, in the jet's own frame, sharing all that it is drawn by. */
export const copyMesh = (root: Object3D, mesh: Mesh): Mesh => {
  const copy = new Mesh(mesh.geometry, mesh.material);

  root.matrixWorld
    .clone()
    .invert()
    .multiply(mesh.matrixWorld)
    .decompose(copy.position, copy.quaternion, copy.scale);

  return copy;
};

/** What closes a hull where its wings were. */
export const copyStumps = (root: Object3D): Mesh[] =>
  meshesOf(root)
    .filter((mesh) => partOf(mesh).stumpOf !== undefined)
    .map((mesh) => copyMesh(root, mesh));

/** A wing by itself, in the jet's own frame, sharing all that it is drawn by. */
export const copyWing = (root: Object3D, wing: Wing): Mesh[] =>
  partsOf(root, (own) => own === wing).map((mesh) => copyMesh(root, mesh));
