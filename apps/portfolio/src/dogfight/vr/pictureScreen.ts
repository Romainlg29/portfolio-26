import { PlaneGeometry } from "three";

/**
 * A plane to show a picture on that was drawn. That has its first row at the
 * top, and a plane has it at the foot.
 */
export const createScreen = (
  widthMeters: number,
  heightMeters: number,
): PlaneGeometry => {
  const plane = new PlaneGeometry(widthMeters, heightMeters);
  const { uv } = plane.attributes;

  for (let corner = 0; corner < uv!.count; corner += 1) {
    uv!.setY(corner, 1 - uv!.getY(corner));
  }

  return plane;
};
