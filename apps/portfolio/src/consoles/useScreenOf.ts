import { useCallback, useSyncExternalStore } from "react";
import type { ScreenPlacement } from "@/camera";
import type { MonitorSide } from "@/desk";
import type { PageName } from "@/router";
import { sideOf } from "./pages";

const placements = new Map<MonitorSide, ScreenPlacement>();
const listeners = new Set<() => void>();
let version = 0;

/** Says where a monitor stands, once the desk is there. */
export const placeMonitor = (
  side: MonitorSide,
  placement: ScreenPlacement,
): void => {
  placements.set(side, placement);
  version += 1;
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};
const readVersion = () => version;

/** Finds the monitor a page is on, for the camera to read it from close. */
export const useScreenOf = () => {
  const placed = useSyncExternalStore(subscribe, readVersion, readVersion);

  return useCallback(
    (page: PageName): ScreenPlacement | null =>
      placed === 0 ? null : (placements.get(sideOf(page)) ?? null),
    [placed],
  );
};
