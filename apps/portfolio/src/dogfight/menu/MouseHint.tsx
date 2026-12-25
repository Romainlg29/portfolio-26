import type { FC } from "react";
import { useIsMouseOffered } from "./useHeadLook";

export const MouseHint: FC = () =>
  useIsMouseOffered() ? (
    <p className="mouse-hint">Click to look round with the mouse</p>
  ) : null;
