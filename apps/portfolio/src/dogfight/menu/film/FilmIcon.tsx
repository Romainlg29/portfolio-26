import type { FC } from "react";
import { type ShapeName, SHAPES } from "@/shell/shapes";

export const FilmIcon: FC<{ name: ShapeName }> = ({ name }) => (
  <svg
    className="film-icon"
    viewBox="0 0 256 256"
    width="20"
    height="20"
    aria-hidden
  >
    <path d={SHAPES[name]} />
  </svg>
);
