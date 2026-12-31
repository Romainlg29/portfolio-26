import type { FC, ReactNode } from "react";
import { keepFocus } from "../keepFocus";
import { CLIP_SHAPES, type ClipShapeName } from "./clipShapes";

export const ClipIcon: FC<{ name: ClipShapeName }> = ({ name }) => (
  <svg className="cut-icon" viewBox="0 0 256 256" aria-hidden>
    <path d={CLIP_SHAPES[name]} />
  </svg>
);

type ClipKeyProps = {
  onPress: () => void;
  /** What it does, where its word is not enough */
  title?: string;
  icon?: ClipShapeName;
  /** Whether it is on, for one that can be */
  isOn?: boolean;
  isDisabled?: boolean;
  /** How it is drawn: by itself on its own ground, or bare on that of others */
  kind?: "plain" | "large" | "bare" | "main";
  children?: ReactNode;
};

/** A button of the editor. It leaves the focus where it is, for the space bar to play. */
export const ClipKey: FC<ClipKeyProps> = ({
  onPress,
  title,
  icon,
  isOn,
  isDisabled,
  kind = "plain",
  children,
}) => (
  <button
    type="button"
    className="cut-key"
    data-kind={kind}
    data-icon={children === undefined ? "only" : undefined}
    title={title}
    aria-label={children === undefined ? title : undefined}
    aria-pressed={isOn}
    disabled={isDisabled}
    onMouseDown={keepFocus}
    onClick={onPress}
  >
    {icon && <ClipIcon name={icon} />}
    {children !== undefined && <span>{children}</span>}
  </button>
);
