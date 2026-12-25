import {
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  RGBAFormat,
} from "three";

/** How a panorama's 8 bit levels become light: see `tools/hangar`. */
export type LightRange = { gain: number; max: number };

const CHANNELS = 4;
const LEVELS = 256;
/** A level that is read back to tell whether the browser lets pixels be read. */
const PROBE = 96;
const PROBE_TOLERANCE = 3;
/** The room's own dim grey, where they may not be. */
const PLAIN_LEVEL = 40;

/** The light each level stands for, as half floats: a step is some 4 %. */
export const lightOfLevels = ({ gain, max }: LightRange): Uint16Array =>
  Uint16Array.from({ length: LEVELS }, (_none, level) =>
    DataUtils.toHalfFloat(
      ((1 + gain * max) ** (level / (LEVELS - 1)) - 1) / gain,
    ),
  );

/**
 * Whether a canvas gives back what is drawn on it. One that hides the device
 * from trackers may give noise, which would be the brightest of hangars.
 */
const isHonest = (context: CanvasRenderingContext2D): boolean => {
  context.fillStyle = `rgb(${PROBE} ${PROBE} ${PROBE})`;
  context.fillRect(0, 0, 1, 1);

  return [...context.getImageData(0, 0, 1, 1).data.subarray(0, 3)].every(
    (level) => Math.abs(level - PROBE) <= PROBE_TOLERANCE,
  );
};

const readLevels = (image: ImageBitmap): Uint8ClampedArray => {
  const { width, height } = image;
  const canvas = document.createElement("canvas");

  Object.assign(canvas, { width, height });

  const context = canvas.getContext("2d", { willReadFrequently: true })!;

  if (!isHonest(context)) {
    return new Uint8ClampedArray(width * height * CHANNELS).fill(PLAIN_LEVEL);
  }

  context.drawImage(image, 0, 0);

  return context.getImageData(0, 0, width, height).data;
};

/** A picture of levels as the light it stands for, for things to shine in. */
export const readPanorama = (
  image: ImageBitmap,
  range: LightRange,
): DataTexture => {
  const levels = readLevels(image);
  const light = lightOfLevels(range);
  const texture = new DataTexture(
    Uint16Array.from(levels, (level) => light[level]!),
    image.width,
    image.height,
    RGBAFormat,
    HalfFloatType,
    EquirectangularReflectionMapping,
  );

  texture.colorSpace = LinearSRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.needsUpdate = true;

  return texture;
};
