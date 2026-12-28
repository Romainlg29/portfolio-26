import type { FC } from "react";
import {
  canFullscreen,
  needsHomeScreen,
  toggleFullscreen,
  useIsFullscreen,
} from "./fullscreen";

type FullscreenProps = { className: string };

const press = (): void => void toggleFullscreen();

/** Gives the page all of the screen, and gives it back. */
export const FullscreenKey: FC<FullscreenProps> = ({ className }) => {
  const isOn = useIsFullscreen();

  return canFullscreen() ? (
    <button
      type="button"
      className={className}
      aria-pressed={isOn}
      onClick={press}
    >
      Fullscreen<span aria-hidden> {isOn ? "on" : "off"}</span>
    </button>
  ) : null;
};

/** What to do instead, where the browser keeps its bars. */
export const HomeScreenHint: FC<FullscreenProps> = ({ className }) =>
  needsHomeScreen() ? (
    <p className={className}>
      Add this page to your Home Screen to see it without the browser bars.
    </p>
  ) : null;
