import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useLayoutEffect } from "react";
import type { PerspectiveCamera } from "three";
import { type PageName, useRoute } from "@/router";
import { useInstance } from "@/scene/useInstance";
import { CameraRig } from "./CameraRig";
import type { ScreenPlacement } from "./framing";
import { useJetSide } from "./jetSide";
import { shotOf } from "./shots";
import { viewOf } from "./stations";
import { useCut } from "./useCut";
import { usePointerSway } from "./usePointerSway";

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
  });

  return null;
};
