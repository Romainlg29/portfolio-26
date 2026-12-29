import { type FC, useCallback } from "react";
import { useWornSession } from "@/headset/useWornSession";
import type { Dogfight } from "../combat/Dogfight";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { useVr } from "./useVr";

type HeadsetProps = { dogfight: Dogfight; display: HeadUpDisplay };

/** Lets a headset show the fight. */
export const Headset: FC<HeadsetProps> = ({ dogfight, display }) => {
  const createPlace = useCallback(async () => {
    const { VrFlight } = await import("./VrFlight");

    return new VrFlight(dogfight, display);
  }, [dogfight, display]);

  useWornSession(createPlace, useVr.setState);

  return null;
};
