import { DataTexture, LinearFilter, LinearMipmapLinearFilter } from "three";
import { halfMetersOf } from "./heights";
import type { Shade } from "./shade";

export const createShadeTexture = ({ texels, cells }: Shade): DataTexture => {
  const texture = new DataTexture(texels, cells + 1, cells + 1);

  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return texture;
};

/** How far one goes on such a texture for a metre of the ground. */
export const shadeScaleOf = (
  shade: Pick<Shade, "cells" | "cellMeters">,
): number => shade.cells / (shade.cells + 1) / (2 * halfMetersOf(shade));
