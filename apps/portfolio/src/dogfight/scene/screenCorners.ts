import { type Mesh, type Object3D, Vector3 } from "three";

/** The wide one first. */
const SCREENS = ["CKPT_Screen_Main_C", "CKPT_Screen_Standby_C"];

/** The corners of the box round each screen, in the frame of the jet. */
export const screenCorners = (model: Object3D): Vector3[][] => {
  model.updateWorldMatrix(true, true);

  return SCREENS.flatMap((name) => {
    const screen = model.getObjectByName(name) as Mesh | undefined;

    if (!screen?.geometry) return [];

    screen.geometry.computeBoundingBox();

    const { min, max } = screen.geometry.boundingBox!;

    return [
      Array.from({ length: 8 }, (_none, i) =>
        model
          .worldToLocal(
            new Vector3(
              i % 2 === 0 ? min.x : max.x,
              i % 4 < 2 ? min.y : max.y,
              i < 4 ? min.z : max.z,
            ).applyMatrix4(screen.matrixWorld),
          )
          .applyMatrix4(model.matrix),
      ),
    ];
  });
};
