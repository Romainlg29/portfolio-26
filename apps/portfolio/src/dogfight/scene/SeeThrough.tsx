import { useFrame } from "@react-three/fiber";
import { type FC, type RefObject, useEffect, useRef } from "react";
import { type Group, MathUtils } from "three";
import { isCalm } from "@/scene/isCalm";
import { useHelmet } from "../hud/useHelmet";
import { AT_ONCE } from "./frames";
import { fadeGhost, wearGhost } from "./ghost";

const FADES_SECONDS = 0.35;

/** Fades the visitor's jet while their helmet shows what is behind it. */
export const SeeThrough: FC<{ jet: RefObject<Group | null> }> = ({ jet }) => {
  const faded = useRef(0);
  const putBack = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      putBack.current?.();
      putBack.current = null;
    },
    [],
  );

  useFrame((_state, seconds) => {
    const goal = Number(useHelmet.getState().isSeeThrough);

    if (faded.current === goal) return;

    if (jet.current) putBack.current ??= wearGhost(jet.current);

    const step = isCalm() ? 1 : seconds / FADES_SECONDS;

    faded.current = MathUtils.clamp(
      faded.current + (goal === 1 ? step : -step),
      0,
      1,
    );
    fadeGhost(MathUtils.smoothstep(faded.current, 0, 1));
    if (faded.current > 0) return;

    putBack.current?.();
    putBack.current = null;
  }, AT_ONCE);

  return null;
};
