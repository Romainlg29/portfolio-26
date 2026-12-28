import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { eyelids } from "@/headset/eyelids";
import { leaveLight } from "@/scene/leaveLight";
import { hangarLight } from "./hangarLight";
import { stayInHangar } from "./useDeck";

const EXPOSURE = 1;

/** Turns the hangar's lights, until only its screens are seen. */
export const DeckLights: FC = () => {
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    // A page that the browser kept was left in the dark
    const wake = ({ persisted }: PageTransitionEvent): void => {
      if (persisted) stayInHangar();
    };

    hangarLight.onTurn = () => invalidate();
    addEventListener("pageshow", wake);

    return () => {
      hangarLight.onTurn = null;
      removeEventListener("pageshow", wake);
    };
  }, [invalidate]);

  useFrame(({ renderer }, deltaSeconds) => {
    const isTurning = hangarLight.step(deltaSeconds);

    // With the eyes shut the screens are not seen either
    eyelids.step(deltaSeconds);
    leaveLight(
      renderer as WebGPURenderer,
      EXPOSURE * eyelids.share,
      hangarLight.share,
    );
    if (isTurning) invalidate();
  });

  return null;
};
