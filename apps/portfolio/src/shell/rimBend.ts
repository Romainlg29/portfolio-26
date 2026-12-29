/** How deep the rim is that bends what is behind it, in pixels. */
const RIM_PIXELS = 14;
/** A channel of a colour that moves nothing. */
const STILL = 128;
const MOST = 127;

/**
 * Which way each pixel behind a pill of glass is moved, as a picture for
 * `feDisplacementMap`: red across, green down. The rim shows what is further in, more so
 * towards its edge, as a thick lens does, and the middle is left as it is.
 */
export const rimBend = (
  width: number,
  height: number,
  radius: number,
): Uint8ClampedArray<ArrayBuffer> => {
  const pixels = new Uint8ClampedArray(width * height * 4);
  const corner = Math.min(radius, width / 2, height / 2);

  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const x = column + 0.5 - width / 2;
      const y = row + 0.5 - height / 2;
      // From the corner's middle, or from the nearest side where there is none
      const across = Math.abs(x) - (width / 2 - corner);
      const down = Math.abs(y) - (height / 2 - corner);
      const outX = Math.max(across, 0);
      const outY = Math.max(down, 0);
      const length = Math.hypot(outX, outY);
      const inside = corner - length - Math.min(Math.max(across, down), 0);
      const share = Math.min(Math.max(1 - inside / RIM_PIXELS, 0), 1);
      const bend = length === 0 ? 0 : (share * share * MOST) / length;
      const at = (row * width + column) * 4;

      pixels[at] = STILL - Math.sign(x) * outX * bend;
      pixels[at + 1] = STILL - Math.sign(y) * outY * bend;
      pixels[at + 2] = STILL;
      pixels[at + 3] = 255;
    }
  }

  return pixels;
};
