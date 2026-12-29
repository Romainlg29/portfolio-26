import { Button } from "glisse";
import type { FC, ReactNode } from "react";
import {
  canFullscreen,
  needsHomeScreen,
  toggleFullscreen,
  useIsFullscreen,
} from "./fullscreen";
import { Icon } from "./Icon";
import { usePress } from "./usePress";

type FullscreenProps = { className: string; children?: ReactNode };

const toggle = (): void => void toggleFullscreen();

/** Gives the page all of the screen, and gives it back. */
export const FullscreenKey: FC<FullscreenProps> = ({ className, children }) => {
  const isOn = useIsFullscreen();
  const press = usePress(toggle, "lift");

  return canFullscreen() ? (
    <button type="button" className={className} aria-pressed={isOn} {...press}>
      {children}
    </button>
  ) : null;
};

const LARGER_ICON = <Icon name="larger" />;
const SMALLER_ICON = <Icon name="smaller" />;

/** The same as a picture, beside others. */
export const FullscreenIconKey: FC = () => {
  const isOn = useIsFullscreen();

  return canFullscreen() ? (
    <Button
      icon={isOn ? SMALLER_ICON : LARGER_ICON}
      title="Fullscreen"
      aria-label="Fullscreen"
      aria-pressed={isOn}
      onClick={toggle}
    />
  ) : null;
};

/** What to do instead, where the browser keeps its bars. */
export const HomeScreenHint: FC<FullscreenProps> = ({ className }) =>
  needsHomeScreen() ? (
    <p className={className}>
      Add this page to your Home Screen to see it without the browser bars.
    </p>
  ) : null;
