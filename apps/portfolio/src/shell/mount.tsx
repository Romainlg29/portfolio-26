import { createRoot } from "react-dom/client";
import { loadScene } from "@/scene/loadScene";
import { followLinks, subscribeToRoute } from "@/router";
import { HangarView } from "./HangarView";
import { reportLoading } from "./loadingScreen";
import { showTextOf } from "./pageText";

/** Draws the hangar in an element. Returns how to take it away. */
export const mountHangar = (element: Element): (() => void) => {
  const root = createRoot(element);
  const stopFollowing = followLinks();
  const stopReporting = reportLoading({ lastWords: "Lights coming on" });
  const stopReading = subscribeToRoute(() => {
    void showTextOf(location.pathname);
  });

  // Its files and its renderer come side by side: it says itself if one fails
  loadScene().catch(() => {});
  root.render(<HangarView />);

  return () => {
    stopFollowing();
    stopReporting();
    stopReading();
    root.unmount();
    delete document.documentElement.dataset.ready;
  };
};
