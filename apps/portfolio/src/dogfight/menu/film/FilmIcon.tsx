import type { FC } from "react";

/** Each on a square of twenty, drawn with a line of the text's colour. */
const PATHS = {
  close: "M5 5l10 10M15 5L5 15",
  play: "M6 3.5v13l10.5-6.5z",
  pause: "M6.5 4v12M13.5 4v12",
  previous: "M5 4v12M15.5 4.5L8 10l7.5 5.5z",
  next: "M15 4v12M4.5 4.5L12 10l-7.5 5.5z",
  frameBack: "M12.5 4.5L7 10l5.5 5.5",
  frameOn: "M7.5 4.5L13 10l-5.5 5.5",
  loop: "M4 9V7.5h11M12.5 5L15 7.5 12.5 10M16 11v1.5H5M7.5 10L5 12.5 7.5 15",
  clip: "M3 5h10v10H3zM13 9l4-2.5v7L13 11",
  photo:
    "M3 6.5h3.5L8 4.5h4l1.5 2H17v9H3zM10 8a2.8 2.8 0 1 0 0 5.6A2.8 2.8 0 0 0 10 8",
  view: "M3 6h7M14 6h3M12 4v4M3 14h3M10 14h7M8 12v4",
  hide: "M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4",
  keys: "M2.5 5.5h15v9h-15zM5.5 8.5h1M9.5 8.5h1M13.5 8.5h1M6.5 11.5h7",
  launch: "M10 3l3 4v7H7V7zM7 11l-2.5 4H7M13 11l2.5 4H13",
  hit: "M10 2.5v4M10 13.5v4M2.5 10h4M13.5 10h4M5 5l2.4 2.4M12.6 12.6L15 15M15 5l-2.4 2.4M7.4 12.6L5 15",
  loss: "M4.5 4.5l11 11M15.5 4.5l-11 11",
  decoys: "M10 5v1M6 10v1M14 10v1M10 14v1",
} as const;

export type IconName = keyof typeof PATHS;

export const FilmIcon: FC<{ name: IconName }> = ({ name }) => (
  <svg
    className="film-icon"
    viewBox="0 0 20 20"
    width="20"
    height="20"
    aria-hidden
  >
    <path d={PATHS[name]} />
  </svg>
);
