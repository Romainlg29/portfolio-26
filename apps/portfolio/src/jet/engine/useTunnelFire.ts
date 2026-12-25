import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { burnTunnel, type TunnelFire, useFloorReflection } from "@/hangar";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@/scene/useInstance";
import { engineReadings, useEngines } from "../engines";
import { LightUp } from "./lightUp";
import { TunnelPuffs } from "./tunnelPuffs";

/** Of the lip's glow, more than this and the floor shows it anew. */
const FLOOR_STEP = 0.03;
const OUT: TunnelFire = { reheatShare: 0, flash: 0, heatShare: 0, seconds: 0 };

/** What the reheat does to the exhaust tunnel, and what is in the air there. */
export type TunnelAir = { lightUp: LightUp; puffs: TunnelPuffs };

export const useTunnelAir = (): TunnelAir => {
  const puffs = useInstance(() => new TunnelPuffs(), []);

  const lightUp = useInstance(() => new LightUp(), []);

  return useMemo(() => ({ lightUp, puffs }), [lightUp, puffs]);
};

/**
 * Lights the exhaust tunnel by the reheat, and lets it cool after: no frame is
 * asked for once it is dark again.
 */
export const useTunnelFire = (
  { lightUp, puffs }: TunnelAir,
  isReady: boolean,
): void => {
  const reflection = useFloorReflection();
  const invalidate = useThree((state) => state.invalidate);
  const isStill = useMemo(isCalm, []);
  const fire = useRef({ ...OUT });
  const floorShows = useRef(0);

  useEffect(() => () => burnTunnel(OUT), []);
  useFrame(({ clock }, deltaSeconds) => {
    const { current } = fire;
    const isOff = useEngines.getState().phase === "off";
    const reheatShare = isOff ? 0 : engineReadings.reheatShare;

    if (!isReady || (reheatShare === 0 && current.heatShare === 0)) return;

    if (isStill) lightUp.settle(reheatShare);
    else lightUp.step(deltaSeconds, reheatShare);

    current.reheatShare = reheatShare;
    current.flash = reheatShare > 0 ? lightUp.flash : 0;
    current.heatShare = lightUp.heatShare;
    current.seconds = isStill ? 0 : clock.elapsedTime;
    burnTunnel(current);
    puffs.blow(reheatShare, lightUp.burst, current.seconds);

    if (
      Math.abs(current.heatShare - floorShows.current) > FLOOR_STEP ||
      current.heatShare === 0
    ) {
      floorShows.current = current.heatShare;
      reflection.touch();
    }
    if (current.heatShare > 0) invalidate();
  });
};
