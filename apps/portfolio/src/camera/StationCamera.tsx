import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect, useLayoutEffect } from "react";
import type { PerspectiveCamera } from "three";
import { type PageName, useRoute } from "@/router";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@/scene/useInstance";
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
 * chosen. It flies there from wherever
 * it is, and cuts into the cockpit and out of it, through the dark.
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
  const cut = useCut();
  const route = useRoute();
  const side = useJetSide((state) => state.side);

  useLayoutEffect(() => {
    const framing = shotOf(route, side, width / height, screenOf);

    cut(viewOf(route, side), (isCut) => {
      rig.flyTo(framing, isCut);
      invalidate();
    });
  }, [rig, route, side, width, height, screenOf, cut, invalidate]);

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
    if (rig.update(camera, deltaSeconds)) invalidate();
    reportFlight(rig.isFlying);
  });

  return null;
};
