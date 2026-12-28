import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type RefObject, useEffect, useRef } from "react";
import type { Group } from "three";
import { useHelmet } from "../hud/useHelmet";
import { AFTER_JETS } from "./frames";
import { HeatMaterial, wearHeat } from "./heat";

/**
 * Has a jet be drawn by its warmth for as long as the helmet's thermal camera is
 * on.
 * @param jet All that is drawn of it
 * @param readThrottle How hot its engines are
 */
export const useHeat = (
  jet: RefObject<Group | null>,
  readThrottle: () => number,
): void => {
  const material = useInstance(() => new HeatMaterial(), []);
  const putBack = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      putBack.current?.();
      putBack.current = null;
    },
    [],
  );

  useFrame(() => {
    const { current } = jet;
    const { isThermalView } = useHelmet.getState();

    if (!current) return;
    if (isThermalView) material.follow(current, readThrottle());
    if (isThermalView === (putBack.current !== null)) return;

    putBack.current?.();
    putBack.current = isThermalView ? wearHeat(current, material) : null;
  }, AFTER_JETS);
};
