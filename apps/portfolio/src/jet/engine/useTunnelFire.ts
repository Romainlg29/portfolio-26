import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  burnTunnel,
  type TunnelFire,
  useFloorReflection,
  warmthOf,
} from "@/hangar";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@aeronautic/core/react";
import { engineReadings, useEngines } from "../engines";
import { FlameFronts } from "./flameFront";
import { LightUp } from "./lightUp";
import { TunnelPuffs } from "./tunnelPuffs";

/** Of the lip's glow, more than this and the floor shows it anew. */
const FLOOR_STEP = 0.03;
const LEAST_DIP = 0.02;
/** The same of the lamps, as they dip. */
const DIP_STEP = 0.08;
const OUT: TunnelFire = {
  left: { light: 0, meters: 0 },
  right: { light: 0, meters: 0 },
  heatShare: 0,
  seconds: 0,
  dip: 0,
};

/** What the reheat does to the exhaust tunnel, and what is in the air there. */
export type TunnelAir = {
  lightUp: LightUp;
  /** The flames as they are drawn, for all that they light */
  fronts: FlameFronts;
  puffs: TunnelPuffs;
};

export const useTunnelAir = (): TunnelAir => {
  const puffs = useInstance(() => new TunnelPuffs(), []);

  const lightUp = useInstance(() => new LightUp(), []);
  const fronts = useInstance(() => new FlameFronts(), []);

  return useMemo(() => ({ lightUp, fronts, puffs }), [lightUp, fronts, puffs]);
};

/**
 * Lights the exhaust tunnel by the reheat, and lets it cool after: no frame is
 * asked for once it is dark again.
 */
export const useTunnelFire = (
  { lightUp, fronts, puffs }: TunnelAir,
  isReady: boolean,
): void => {
  const reflection = useFloorReflection();
  const invalidate = useThree((state) => state.invalidate);
  const isStill = useMemo(isCalm, []);
  const fire = useRef<TunnelFire>({
    ...OUT,
    left: fronts.left,
    right: fronts.right,
  });
  const floorShows = useRef(0);
  const floorDips = useRef(0);

  useEffect(() => () => burnTunnel(OUT), []);
  useFrame(({ clock }, deltaSeconds) => {
    const { current } = fire;
    const isOff = useEngines.getState().phase === "off";
    const reheatShare = isOff ? 0 : engineReadings.reheatShare;

    if (!isReady || (reheatShare === 0 && current.heatShare === 0)) return;

    if (isStill) {
      fronts.settle(engineReadings);
      lightUp.settle(reheatShare, warmthOf(current));
    } else {
      lightUp.step(deltaSeconds, reheatShare, warmthOf(current));
      fronts.step(deltaSeconds, engineReadings, lightUp.flash);
    }

    current.heatShare = lightUp.heatShare;
    current.seconds = isStill ? 0 : clock.elapsedTime;
    // Less than this is none, for the last of it not to hang on
    current.dip = lightUp.dip > LEAST_DIP ? lightUp.dip : 0;
    burnTunnel(current);
    puffs.blow(warmthOf(current), lightUp.burst, current.seconds);

    if (
      Math.abs(current.heatShare - floorShows.current) > FLOOR_STEP ||
      current.heatShare === 0 ||
      Math.abs(current.dip - floorDips.current) > DIP_STEP
    ) {
      floorShows.current = current.heatShare;
      floorDips.current = current.dip;
      reflection.touch();
    }
    if (current.heatShare > 0) invalidate();
  });
};
