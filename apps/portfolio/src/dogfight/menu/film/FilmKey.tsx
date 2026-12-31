import type { FC, ReactNode } from "react";
import { keepFocus } from "../keepFocus";
import type { ShapeName } from "@/shell/shapes";
import { FilmIcon } from "./FilmIcon";

type FilmKeyProps = {
  onPress: () => void;
  /** What it does, where its word is not enough */
  title?: string;
  /** The key that does the same */
  shortcut?: string;
  icon?: ShapeName;
  /** Whether it is on, for one that can be */
  isChosen?: boolean | undefined;
  isDisabled?: boolean;
  /** Whether the sheet that it opens is there */
  isOpen?: boolean;
  /** What is seen of it. Beside an icon it makes way on a narrow screen */
  children?: ReactNode;
};

/**
 * A button of a replay's controls. It leaves the focus where it is, for the
 * space bar to go on playing or wait.
 */
export const FilmKey: FC<FilmKeyProps> = ({
  onPress,
  title,
  shortcut,
  icon,
  isChosen,
  isDisabled,
  isOpen,
  children,
}) => {
  const hint =
    title !== undefined && shortcut !== undefined
      ? `${title} (${shortcut})`
      : title;

  return (
    <button
      type="button"
      className="film-key"
      title={hint}
      aria-label={icon ? title : undefined}
      aria-pressed={isChosen}
      aria-haspopup={isOpen === undefined ? undefined : "dialog"}
      aria-expanded={isOpen}
      disabled={isDisabled}
      onMouseDown={keepFocus}
      onClick={onPress}
    >
      {icon && <FilmIcon name={icon} />}
      {children !== undefined && <span>{children}</span>}
    </button>
  );
};
