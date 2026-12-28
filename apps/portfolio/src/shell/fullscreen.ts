import { useSyncExternalStore } from "react";
import { isHeadset } from "@/quality/isHeadset";

/** An iPad had it under these names before the standard's. */
type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type AppleNavigator = Navigator & { standalone?: boolean };

const CHANGES = ["fullscreenchange", "webkitfullscreenchange"];

/**
 * The page that takes the screen. In the hangar's frame it is the hangar's: the
 * frame alone would still cover it once the fight is left.
 */
const findPage = (): WebkitDocument => {
  try {
    return window.parent.document;
  } catch {
    // In the frame of a site that is not ours
    return document;
  }
};

export const isFullscreen = (): boolean => {
  const page = findPage();

  return (page.fullscreenElement ?? page.webkitFullscreenElement) != null;
};

const follow = (onChange: () => void): (() => void) => {
  const page = findPage();

  for (const change of CHANGES) page.addEventListener(change, onChange);

  return () => {
    for (const change of CHANGES) page.removeEventListener(change, onChange);
  };
};

export const useIsFullscreen = (): boolean =>
  useSyncExternalStore(follow, isFullscreen);

/** A headset shows the page in a window of its own, and has VR to fill the view. */
export const canFullscreen = (): boolean => {
  const page = findPage();

  return (
    (page.fullscreenEnabled || page.webkitFullscreenEnabled === true) &&
    !isHeadset()
  );
};

/** To be called by a press. All of the page goes, with what is laid over it. */
export const toggleFullscreen = async (): Promise<void> => {
  const page = findPage();
  const root: WebkitElement = page.documentElement;

  try {
    if (isFullscreen()) {
      await (page.exitFullscreen ?? page.webkitExitFullscreen)?.call(page);
    } else {
      await (root.requestFullscreen ?? root.webkitRequestFullscreen)?.call(
        root,
        { navigationUI: "hide" },
      );
    }
  } catch {
    // The browser refused: the page stays as it is
  }
};

/**
 * Whether only the Home Screen rids this page of the browser's bars, as on an
 * iPhone. Apple's browsers alone say whether they were opened from there.
 */
export const needsHomeScreen = (): boolean =>
  !canFullscreen() &&
  navigator.maxTouchPoints > 1 &&
  (navigator as AppleNavigator).standalone === false;
