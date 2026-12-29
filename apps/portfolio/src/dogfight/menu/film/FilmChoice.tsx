import type { FC, ReactNode } from "react";
import { focusFirst } from "@/shell/Picker";
import { FilmIcon } from "./FilmIcon";

type ChoiceProps = {
  name: string;
  /** A line under it */
  says?: string;
  isChosen: boolean;
  onChoose: () => void;
  /** What is before its name, and after it */
  mark?: ReactNode;
  children?: ReactNode;
};

/** One of a list on a sheet: the one that is chosen has a tick. */
export const FilmChoice: FC<ChoiceProps> = ({
  name,
  says,
  isChosen,
  onChoose,
  mark,
  children,
}) => (
  <button
    ref={isChosen ? focusFirst : undefined}
    type="button"
    className="film-choice"
    aria-pressed={isChosen}
    onClick={onChoose}
  >
    {mark}
    <span>
      {name}
      {says !== undefined && <small>{says}</small>}
    </span>
    {children}
    {isChosen && <FilmIcon name="chosen" />}
  </button>
);
