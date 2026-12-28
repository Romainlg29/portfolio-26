/** Wide enough for the lamps to be seen in it, and quick to read back. */
const SAMPLE_PIXELS = 64;

/** Whether pixels, four bytes each, are all black, whatever their alpha. */
export const isAllBlack = (pixels: Uint8ClampedArray): boolean =>
  pixels.every((value, index) => value === 0 || index % 4 === 3);

/**
 * Whether nothing can be seen in a canvas. A graphics card that refuses a frame
 * tells nobody in time: the picture is black, and no error is thrown. It must
 * be asked in the frame that was drawn, as the canvas is emptied after it.
 */
export const isBlank = (canvas: HTMLCanvasElement): boolean => {
  const sample = document.createElement("canvas");

  sample.width = SAMPLE_PIXELS;
  sample.height = SAMPLE_PIXELS;

  try {
    const context = sample.getContext("2d")!;

    context.drawImage(canvas, 0, 0, SAMPLE_PIXELS, SAMPLE_PIXELS);

    return isAllBlack(
      context.getImageData(0, 0, SAMPLE_PIXELS, SAMPLE_PIXELS).data,
    );
  } catch {
    // It cannot be told: what is drawn is left as it is
    return false;
  }
};

type Picture = {
  isBlack: boolean;
  /** Whether no other will be drawn to be judged instead */
  isLast: boolean;
  isWebGL: boolean;
};

/**
 * What to do with a first picture. WebGPU may refuse a frame and say nothing, so
 * one that stays black is broken. WebGL says so itself when it is lost, while a
 * headset's browser may give a copy that is black of a picture that is not: there
 * it is shown whatever the copy says.
 */
export const judgePicture = ({
  isBlack,
  isLast,
  isWebGL,
}: Picture): "good" | "again" | "broken" => {
  if (!isBlack) return "good";
  if (!isLast) return "again";

  return isWebGL ? "good" : "broken";
};
