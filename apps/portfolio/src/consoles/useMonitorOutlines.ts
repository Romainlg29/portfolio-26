import { useEffect } from "react";
import type { Mesh } from "three";
import { placeOutline } from "@/access";
import { type MonitorSide, screenCorners } from "@/desk";
import type { Console } from "./Console";
import { monitorPages } from "./pages";

/** Lets each page of a monitor be outlined: all of the glass, and its tab. */
export const useMonitorOutlines = (
  side: MonitorSide,
  mesh: Mesh,
  screen: Console,
): void => {
  useEffect(() => {
    const stops = monitorPages[side].map((page) =>
      placeOutline(page, () => {
        const tab = screen.boxOf(`tab:${page}`);

        return [
          { node: null, points: screenCorners(mesh), look: "panel" },
          ...(tab
            ? [
                {
                  node: null,
                  points: screenCorners(mesh, tab),
                  look: "tab" as const,
                },
              ]
            : []),
        ];
      }),
    );

    return () => {
      for (const stop of stops) stop();
    };
  }, [side, mesh, screen]);
};
