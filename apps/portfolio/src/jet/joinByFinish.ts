import {
  type BufferGeometry,
  Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import type { PartLight } from "./partLight";
import { finishKey, JetMaterial, type LampLight } from "./JetMaterial";
import { joinGeometry, type JoinedPart } from "./joinGeometry";

/** The airframe's paint, smooth between its seams. */
const SKIN = "Airframe_RAM_Grey";

/** The materials of one model, each made once. */
export class Finishes {
  protected readonly _materials = new Map<string, JetMaterial>();
  protected readonly _lamps: LampLight | undefined;

  /** @param lamps What lights their parts, when it is not the bay's lamps */
  constructor(lamps?: LampLight) {
    this._lamps = lamps;
  }

  get(source: MeshStandardMaterial): JetMaterial {
    const key = finishKey(source);
    const known = this._materials.get(key);

    if (known) return known;

    const material = new JetMaterial(source, source.name === SKIN, this._lamps);

    this._materials.set(key, material);

    return material;
  }
}

/** A mesh, placed in the frame of a node it is under or beside. */
export const partIn = (
  mesh: Mesh,
  holder: Object3D,
  light?: PartLight,
): JoinedPart => ({
  mesh,
  light,
  matrix: new Matrix4()
    .copy(holder.matrixWorld)
    .invert()
    .multiply(mesh.matrixWorld),
});

/** Joins parts that stay together: a geometry for each kind of finish. */
export const joinByFinish = (
  parts: readonly JoinedPart[],
  finishes: Finishes,
): { geometry: BufferGeometry; material: JetMaterial }[] => {
  const groups = new Map<JetMaterial, JoinedPart[]>();

  for (const part of parts) {
    const material = finishes.get(part.mesh.material as MeshStandardMaterial);
    const group = groups.get(material);

    if (group) group.push(part);
    else groups.set(material, [part]);
  }

  return Array.from(groups, ([material, group]) => ({
    geometry: joinGeometry(group),
    material,
  }));
};
