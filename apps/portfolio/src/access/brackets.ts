/** Four points round something flat, in pixels: x then y of each. */
export type Quad = Float64Array;

/** What is drawn stands this far off what it is round. */
const GAP_PIXELS = 6;
const ARM_SHARE = 0.14;
const LONGEST_ARM_PIXELS = 26;

const COORDINATES = 8;

const round = (value: number): number => Math.round(value * 10) / 10;

/** Moves each corner away from its two neighbours. */
const spread = (quad: Quad, pixels: number): Quad => {
  const wider = Float64Array.from(quad);

  for (let corner = 0; corner < COORDINATES; corner += 2) {
    for (const step of [2, COORDINATES - 2]) {
      const other = (corner + step) % COORDINATES;
      const across = quad[corner]! - quad[other]!;
      const down = quad[corner + 1]! - quad[other + 1]!;
      const length = Math.hypot(across, down) || 1;

      wider[corner]! += (across / length) * pixels;
      wider[corner + 1]! += (down / length) * pixels;
    }
  }

  return wider;
};

/** A point some way from a corner to another. */
const towards = (quad: Quad, corner: number, other: number): string => {
  const across = quad[other]! - quad[corner]!;
  const down = quad[other + 1]! - quad[corner + 1]!;
  const length = Math.hypot(across, down) || 1;
  const share = Math.min(ARM_SHARE, LONGEST_ARM_PIXELS / length);

  return `${round(quad[corner]! + across * share)} ${round(quad[corner + 1]! + down * share)}`;
};

/** An SVG path of a bracket on each corner, as they lie. */
export const bracketPath = (quad: Quad): string => {
  const wide = spread(quad, GAP_PIXELS);
  let path = "";

  for (let corner = 0; corner < COORDINATES; corner += 2) {
    const before = (corner + COORDINATES - 2) % COORDINATES;
    const after = (corner + 2) % COORDINATES;

    path +=
      `M${towards(wide, corner, before)}` +
      `L${round(wide[corner]!)} ${round(wide[corner + 1]!)}` +
      `L${towards(wide, corner, after)}`;
  }

  return path;
};

/** An SVG path all the way round. */
export const framePath = (quad: Quad): string => {
  let path = "";

  for (let corner = 0; corner < COORDINATES; corner += 2) {
    path += `${corner === 0 ? "M" : "L"}${round(quad[corner]!)} ${round(quad[corner + 1]!)}`;
  }

  return `${path}Z`;
};
