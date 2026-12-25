import type { MonitorSide } from "@/desk";
import type { PageName } from "@/router";

export type { MonitorSide };

/** Which pages each monitor holds, the first being what it shows at rest. */
export const monitorPages: Readonly<Record<MonitorSide, readonly PageName[]>> =
  {
    left: ["projects", "about"],
    right: ["aircraft", "github", "articles", "contact"],
  };

/** The monitor a page is on. */
export const sideOf = (page: PageName): MonitorSide =>
  monitorPages.left.includes(page) ? "left" : "right";
