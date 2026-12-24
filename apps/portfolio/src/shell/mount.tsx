import { createRoot } from "react-dom/client";
import { followLinks } from "@/router";
import { HangarView } from "./HangarView";
import { reportLoading } from "./loadingScreen";

/** Draws the hangar in an element. Returns how to take it away. */
export const mountHangar = (element: Element): (() => void) => {
  const root = createRoot(element);
  const stopFollowing = followLinks();
  const stopReporting = reportLoading();

  root.render(<HangarView />);

  return () => {
    stopFollowing();
    stopReporting();
    root.unmount();
    delete document.documentElement.dataset.ready;
  };
};
