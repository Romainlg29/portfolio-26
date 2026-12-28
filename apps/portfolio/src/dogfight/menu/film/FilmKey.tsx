import type { FC, ReactNode } from "react";
import { keepFocus } from "../keepFocus";
import { FilmIcon, type IconName } from "./FilmIcon";

type FilmKeyProps = {
  onPress: () => void;
  /** What it does, where its word is not enough */
  title?: string;
  /** The key that does the same */
  shortcut?: string;
  icon?: IconName;
  /** Whether it is on, for one that can be */
  isChosen?: boolean | undefined;
  isMain?: boolean;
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
  isMain = false,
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
      data-main={isMain || undefined}
      title={hint}
      aria-label={icon ? title : undefined}
      aria-pressed={isChosen}
      onMouseDown={keepFocus}
      onClick={onPress}
    >
      {icon && <FilmIcon name={icon} />}
      {children !== undefined && <span>{children}</span>}
    </button>
  );
};
