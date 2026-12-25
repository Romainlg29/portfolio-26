import { Mesh, type MeshStandardMaterial, type Object3D, Vector3 } from "three";
import { uniform } from "three/tsl";
import { joinByFinish, partIn, Finishes } from "./joinByFinish";
import type { PartLight } from "./partLight";

const STRIPS = "Light_Formation";
const NAME = "AIRFRAME_FormationGlow";
/** Off the strips it lies on, in metres, for the two not to fight. */
const LIFT = 0.002;
/** The strips' paint is nearly black, and takes this much to glow. */
const COLOR = new Vector3(9, 14, 8);

const WHOLE: PartLight = { share: 1, lampAt: () => 1 };

/** What the strips give now, by their knob. */
const stripLight = uniform(new Vector3(0, 0, 0));

const lift = (mesh: Mesh): Mesh => {
  const geometry = mesh.geometry.clone();
  const { position, normal } = geometry.attributes;
  const point = new Vector3();
  const out = new Vector3();

  for (let i = 0; i < position!.count; i += 1) {
    point.fromBufferAttribute(position!, i);
    out.fromBufferAttribute(normal!, i);
    point.addScaledVector(out, LIFT);
    position!.setXYZ(i, point.x, point.y, point.z);
  }

  const lifted = new Mesh(geometry, mesh.material);

  lifted.matrixWorld.copy(mesh.matrixWorld);

  return lifted;
};

const show = (glow: Object3D, isShown: boolean): void => {
  glow.visible = isShown;
  // `showParts` asks this of every part
  glow.userData.visible_default = isShown;
};

/**
 * Lays a glow over a model's formation strips, which is not drawn until they
 * are lit: the jet's own shader, and one draw more.
 * @param meshes The model's, before its parts are joined, as it stands
 */
export const createFormationGlow = (
  model: Object3D,
  meshes: readonly Mesh[],
): Mesh | null => {
  const strips = meshes.filter(
    ({ material }) => (material as MeshStandardMaterial).name === STRIPS,
  );

  if (strips.length === 0) return null;

  const parts = strips.map((mesh) => partIn(lift(mesh), model, WHOLE));
  const [joined] = joinByFinish(parts, new Finishes(stripLight));
  const glow = new Mesh(joined!.geometry, joined!.material);

  glow.name = NAME;
  show(glow, false);

  return glow;
};

/** Lights a model's strips, 0 to 1. */
export const lightFormation = (model: Object3D, share: number): void => {
  const glow = model.getObjectByName(NAME);

  stripLight.value.copy(COLOR).multiplyScalar(share);
  if (glow) show(glow, share > 0);
};
