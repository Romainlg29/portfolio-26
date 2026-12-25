import { useFrame, useThree } from "@react-three/fiber";
import {
  type FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";
import type { PerspectiveCamera } from "three";
import { useDeparture } from "@/departure/useDeparture";
import { useWayOut } from "@/departure/useWayOut";
import { type PageName, useRoute } from "@/router";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { poseOf } from "@/stage/climbPath";
import { Staging } from "@/stage/Staging";
import { useAct } from "@/stage/useAct";
import { useSkip } from "@/stage/useSkip";
import { CameraRig } from "./CameraRig";
import type { ScreenPlacement } from "./framing";
import { reportFlight } from "./flight";
import { useJetSide } from "./jetSide";
import { useLook } from "./look";
import { shotOf } from "./shots";
import { viewOf } from "./stations";
import { useCut } from "./useCut";
import { usePointerSway } from "./usePointerSway";

/** Turns the head as the pilot asks, and ahead again once out of the seat. */
const useHead = (rig: CameraRig, isSeated: boolean): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const stop = useLook.subscribe((look) => {
      rig.look(look, isCalm());
      invalidate();
    });

    return stop;
  }, [rig, invalidate]);

  useEffect(() => {
    if (!isSeated) return;

    return () => useLook.getState().lookAhead();
  }, [isSeated]);
};

/**
 * The camera, at the station the address names, and at the jet on the side
 * chosen. It flies there from wherever it is, climbs into the cockpit and out
 * of it, and goes through the dark where it can do neither.
 */
export const StationCamera: FC<{
  /** Where the monitor of a page is, to read it from close */
  screenOf: (page: PageName) => ScreenPlacement | null;
}> = ({ screenOf }) => {
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const invalidate = useThree((state) => state.invalidate);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const rig = useInstance(() => new CameraRig(), []);
  const staging = useInstance(() => new Staging(rig), [rig]);
  const cut = useCut();
  const route = useRoute();
  const side = useJetSide((state) => state.side);

  const isHome = useDeparture((state) => state.phase === null);
  const wasHome = useRef(true);

  useLayoutEffect(() => {
    // Who comes back in from the doors is put back, not flown through the jet
    const isBack = isHome && !wasHome.current;

    wasHome.current = isHome;

    const framing = shotOf(route, side, { width, height }, screenOf);

    cut(viewOf(route, side), (passage) => {
      if (passage === "climb") {
        staging.climb(route.station === "cockpit", poseOf(framing));
      } else if (passage !== "stay" || !staging.aimAt(poseOf(framing))) {
        staging.leave();
        rig.flyTo(framing, isBack || passage === "cut" || isCalm());
      }
      invalidate();
    });
  }, [
    rig,
    staging,
    route,
    side,
    width,
    height,
    screenOf,
    cut,
    invalidate,
    isHome,
  ]);

  useWayOut(rig, staging);
  useSkip(staging);
  useEffect(() => useAct.subscribe(() => invalidate()), [invalidate]);
  useHead(rig, route.station === "cockpit");
  usePointerSway(
    useCallback(
      (across, up) => {
        rig.sway(across, up);
        invalidate();
      },
      [rig, invalidate],
    ),
  );

  useFrame((_state, deltaSeconds) => {
    const isStaged = staging.update(deltaSeconds);

    if (rig.update(camera, deltaSeconds) || isStaged) invalidate();
    reportFlight(rig.isFlying || isStaged);
  });

  return null;
};
