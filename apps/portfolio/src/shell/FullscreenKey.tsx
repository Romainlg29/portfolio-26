import type { FC } from "react";
import {
  canFullscreen,
  needsHomeScreen,
  toggleFullscreen,
  useIsFullscreen,
} from "./fullscreen";
import { Icon } from "./Icon";
import { usePress } from "./usePress";

type FullscreenProps = { className: string };

const toggle = (): void => void toggleFullscreen();

/** Gives the page all of the screen, and gives it back. */
export const FullscreenKey: FC<FullscreenProps> = ({ className }) => {
  const isOn = useIsFullscreen();
  const press = usePress(toggle, "lift");

  return canFullscreen() ? (
    <button type="button" className={className} aria-pressed={isOn} {...press}>
      Fullscreen<span aria-hidden> {isOn ? "on" : "off"}</span>
    </button>
  ) : null;
};

/** The same as a picture, beside others. */
export const FullscreenIconKey: FC<FullscreenProps> = ({ className }) => {
  const isOn = useIsFullscreen();
  const press = usePress(toggle, "lift");

  return canFullscreen() ? (
    <button
      type="button"
      className={className}
      title="Fullscreen"
      aria-label="Fullscreen"
      aria-pressed={isOn}
      {...press}
    >
      <Icon name={isOn ? "smaller" : "larger"} />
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
