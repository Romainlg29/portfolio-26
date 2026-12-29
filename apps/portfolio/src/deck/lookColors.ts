import type { Paint, Visor } from "./useLook";

/** What the helmet's lines and letters are drawn in. */
export const VISOR_COLORS: Readonly<Record<Visor, string>> = {
  green: "#9dffb0",
  amber: "#ffcf6b",
  aqua: "#8ff5f0",
  violet: "#d9b8ff",
  rose: "#ffb8d9",
};

/** The two shades of a paint, as a picture of it has them. */
export const PAINT_COLORS: Readonly<
  Record<Paint, { dark: string; light: string }>
> = {
  grey: { dark: "#74787d", light: "#74787d" },
  ocean: { dark: "#2c4a6b", light: "#8fb0c8" },
  desert: { dark: "#7a5a3c", light: "#d3b78a" },
  aggressor: { dark: "#26272b", light: "#b0302a" },
  gold: { dark: "#2b2925", light: "#e0ac3c" },
};
