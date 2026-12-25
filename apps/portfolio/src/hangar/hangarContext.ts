import { createContext, useContext } from "react";
import type { Lighting } from "./Lighting";
import type { PlanarReflection } from "./PlanarReflection";

type HangarContextValue = {
  lighting: Lighting;
  reflection: PlanarReflection;
};

export const HangarContext = createContext<HangarContextValue | null>(null);

export const useHangar = (): HangarContextValue => {
  const hangar = useContext(HangarContext);

  if (hangar === null) {
    throw new Error("The jet, the desk and the floor must sit in a <Hangar>");
  }

  return hangar;
};

/** The hangar's light, for what gets it ready. */
export const useLighting = (): Lighting => useHangar().lighting;

/** The floor's reflection, for what moves to say it has: `touch()`. */
export const useFloorReflection = (): PlanarReflection =>
  useHangar().reflection;
