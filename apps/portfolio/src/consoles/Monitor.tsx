import {
  type FC,
  type ReactNode,
  useCallback,
  useLayoutEffect,
  useMemo,
} from "react";
import { type MonitorSide, placeScreen, useDesk } from "@/desk";
import { navigate, pagePath, useRoute } from "@/router";
import { MonitorContext } from "./monitorContext";
import { sideOf } from "./pages";
import { useCaret } from "./useCaret";
import { useConsole } from "./useConsole";
import { useConsoleKeys } from "./useConsoleKeys";
import { useConsolePointer } from "./useConsolePointer";
import { useMonitorOutlines } from "./useMonitorOutlines";
import { placeMonitor } from "./useScreenOf";
import { useShownPage } from "./useShownPage";

/**
 * One of the desk's monitors. The consoles inside it are its pages: it shows
 * the one the address names, or the last it showed.
 */
export const Monitor: FC<{ side: MonitorSide; children: ReactNode }> = ({
  side,
  children,
}) => {
  const mesh = useDesk().screens[side];
  const { station, page } = useRoute();
  const shown = useShownPage(side);
  const { screen, material } = useConsole(mesh);
  const isAtConsole = station === "console";
  const isBeingRead = isAtConsole && page !== null && sideOf(page) === side;

  useLayoutEffect(() => placeMonitor(side, placeScreen(mesh)), [side, mesh]);
  useConsoleKeys(screen, isBeingRead);
  useCaret(screen, material, isBeingRead);
  useMonitorOutlines(side, mesh, screen);

  const handlers = useConsolePointer({
    screen,
    material,
    page: shown,
    isOpen: isAtConsole,
    onOpen: useCallback(() => navigate(pagePath(shown)), [shown]),
  });
  const monitor = useMemo(
    () => ({ console: screen, page: shown }),
    [screen, shown],
  );

  return (
    <MonitorContext value={monitor}>
      <primitive object={mesh} {...handlers} />
      {children}
    </MonitorContext>
  );
};
