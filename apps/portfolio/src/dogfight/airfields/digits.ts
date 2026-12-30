import { CanvasTexture, LinearMipmapLinearFilter } from "three";

/** How many digits lie beside each other on the picture. */
export const DIGITS = 10;

const WIDTH = 48;
const HEIGHT = 128;
/** Of a runway's own letters, as a font that every device has comes near it. */
const FONT = `700 ${HEIGHT}px "Arial Narrow", Arial, sans-serif`;

/** The digits that runways are numbered with, white on black, 0 first. */
export const createDigits = (): CanvasTexture => {
  const canvas = document.createElement("canvas");

  canvas.width = WIDTH * DIGITS;
  canvas.height = HEIGHT;

  const context = canvas.getContext("2d")!;

  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "white";
  context.font = FONT;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  for (let digit = 0; digit < DIGITS; digit += 1) {
    // Cut off on both sides by its neighbours, if a font is wider
    context.fillText(
      String(digit),
      (digit + 0.5) * WIDTH,
      HEIGHT * 0.88,
      WIDTH * 0.84,
    );
  }

  const texture = new CanvasTexture(canvas);

  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 8;

  return texture;
};
