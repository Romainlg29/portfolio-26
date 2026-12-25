import { createContext, useContext, useLayoutEffect } from "react";
import type { PageName } from "@/router";
import type { Console, Paint } from "./Console";

type MonitorContextValue = {
  console: Console;
  /** The page the monitor shows */
  page: PageName;
};

export const MonitorContext = createContext<MonitorContextValue | null>(null);

/**
 * Draws a page on the monitor this is in, while that is the page it shows.
 * @returns The monitor's console while it shows the page, for a page that
 *   changes to have it drawn again
 */
export const useConsolePage = (
  page: PageName,
  paint: Paint,
): Console | null => {
  const monitor = useContext(MonitorContext);

  if (monitor === null) {
    throw new Error(`The ${page} console must sit inside a <Monitor>`);
  }

  const { console: screen, page: shown } = monitor;

  useLayoutEffect(() => {
    if (shown === page) screen.show(paint);
  }, [screen, shown, page, paint]);

  return shown === page ? screen : null;
};
