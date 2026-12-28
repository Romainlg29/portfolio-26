import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect, useLayoutEffect } from "react";
import type { PerspectiveCamera } from "three";
import { hangarLight } from "@/deck/hangarLight";
import { useHeadset } from "@/headset/useHeadset";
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
import { isCameraStill } from "./isCameraStill";
import { useJetSide } from "./jetSide";
import { useLook } from "./look";
import { shotOf } from "./shots";
import { viewOf } from "./stations";
import { useCut } from "./useCut";
import { usePointerSway } from "./usePointerSway";

/** Less light than this hides that the head is somewhere else at once. */
const DARK_SHARE = 0.05;

/** Turns the head as the pilot asks, and ahead again once out of the seat. */
const useHead = (rig: CameraRig, isSeated: boolean): void => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const stop = useLook.subscribe((look) => {
      rig.look(look, isCalm() || hangarLight.share < DARK_SHARE);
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
 * of it, and goes through the dark where it can do neither. A headset's wearer
 * is only put there, and moves it by themselves.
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

  useLayoutEffect(() => {
    const framing = shotOf(route, side, { width, height }, screenOf);

    cut(viewOf(route, side), (passage) => {
      if (passage === "climb") {
        staging.climb(route.station === "cockpit", poseOf(framing));
      } else if (passage !== "stay" || !staging.aimAt(poseOf(framing))) {
        staging.leave();
        rig.flyTo(framing, passage === "cut" || isCameraStill());
        // From page to page of a place its wearer stays as they stand
        if (passage !== "stay") {
          useHeadset.getState().wearer?.standAt(viewOf(route, side));
        }
      }
      invalidate();
    });
  }, [rig, staging, route, side, width, height, screenOf, cut, invalidate]);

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
    const { wearer } = useHeadset.getState();

    if (wearer) {
      wearer.look(camera);
      reportFlight(false);

      return;
    }

    if (rig.update(camera, deltaSeconds) || isStaged) invalidate();
    reportFlight(rig.isFlying || isStaged);
  });

  return null;
};
