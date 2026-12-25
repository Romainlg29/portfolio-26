import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { isCalm } from "@/scene/isCalm";
import { playCue } from "@/sound/cues";
import { canopy } from "@/stage/Canopy";
import { useAct } from "@/stage/useAct";
import { useJetSettings } from "./settings";

/** When somebody waits to climb under it. */
const HURRIED_PACE = 1.5;
/** The bow's latch, over the panel. */
const LATCH = [0, 1.15, -4.6] as const;

const click = (): void => playCue("canopyLatch", [...LATCH]);

/**
 * Raises the canopy and lowers it, for every model of the jet at once: as it
 * is set, or while the visitor climbs under it.
 */
export const CanopyRunner: FC = () => {
  const invalidate = useThree((state) => state.invalidate);
  const isSetOpen = useJetSettings((state) => state.isCanopyOpen);
  const isClimbing = useAct(
    ({ act }) => act === "climbIn" || act === "climbOut",
  );
  const isOpen = isSetOpen || isClimbing;

  useEffect(() => {
    canopy.pace = isClimbing ? HURRIED_PACE : 1;
  }, [isClimbing]);

  useEffect(() => {
    if (!canopy.turnTo(isOpen)) return;

    if (isOpen) click();
    if (isCalm()) canopy.settle();
    invalidate();
  }, [isOpen, invalidate]);

  useFrame((_state, deltaSeconds) => {
    if (!canopy.step(deltaSeconds)) return;

    if (!canopy.isMoving && canopy.degrees === 0) click();
    invalidate();
  });

  return null;
};
