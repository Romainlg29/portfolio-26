import {
  DataTexture,
  LinearFilter,
  type PixelFormat,
  RGBAFormat,
  RGFormat,
  RepeatWrapping,
  SRGBColorSpace,
} from "three";

const createTexel = (
  bytes: readonly number[],
  format: PixelFormat = RGBAFormat,
): DataTexture => {
  const texel = new DataTexture(new Uint8Array(bytes), 1, 1, format);

  texel.wrapS = RepeatWrapping;
  texel.wrapT = RepeatWrapping;
  // One that is not filtered is read by other code
  texel.magFilter = LinearFilter;
  texel.minFilter = LinearFilter;
  texel.needsUpdate = true;

  return texel;
};

/**
 * One texel each, for what has no map of its own to read, and so to be drawn
 * by the same shader as what has: a shader costs far more to make than a texel
 * does to read.
 */
export const plainColor = createTexel([255, 255, 255, 255]);
export const plainBlack = createTexel([0, 0, 0, 255]);
export const plainRoughness = createTexel([255, 255, 255, 255]);
/** Two slopes and not the rest, as the maps are kept: read by the same code. */
export const plainNormals = createTexel([128, 128], RGFormat);
/** Of what nothing ever struck: see `Scars`. */
export const plainScars = createTexel([0, 0], RGFormat);

plainColor.colorSpace = SRGBColorSpace;
plainBlack.colorSpace = SRGBColorSpace;
