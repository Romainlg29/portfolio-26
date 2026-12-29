import type { RootStore } from "@react-three/fiber";
import { type FC, useCallback } from "react";
import { useFloorReflection } from "@/hangar";
import { firstPicture } from "@/loading/progress";
import { useHeadset } from "./useHeadset";
import { useWornSession } from "./useWornSession";

/** Lets a headset show the hangar. */
export const Headset: FC = () => {
  const reflection = useFloorReflection();
  const createPlace = useCallback(
    async (store: RootStore) => {
      const { HangarVisit } = await import("./HangarVisit");

      // Before it the page would find its own picture black, and give up
      await firstPicture;

      return new HangarVisit(store, reflection);
    },
    [reflection],
  );

  useWornSession(createPlace, useHeadset.setState);

  return null;
};
