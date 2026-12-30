import { useInstance } from "@aeronautic/core/react";
import { useState } from "react";
import { addressOf } from "@/loading";
import type { QualityTier } from "@/quality";
import { Ground, type GroundLight } from "../ground";
import { amountsOf } from "./amounts";
import { Sea } from "./Sea";

const TILES = "/tiles/ground/tileset.json";
const BUILDINGS = "/tiles/buildings/index.json";

/** What is under the fight: the island, and the sea round it. */
export const useSurface = (
  light: GroundLight,
  tier: QualityTier,
): { ground: Ground; sea: Sea } => {
  const {
    groundPixels: coarsestPixels,
    buildingMeters: reachMeters,
    sea: detail,
  } = amountsOf(tier);
  const [failure, setFailure] = useState<Error | null>(null);
  const ground = useInstance(
    () =>
      new Ground({
        light,
        address: addressOf(TILES),
        coarsestPixels,
        buildings: { address: addressOf(BUILDINGS), reachMeters },
        onFailure: setFailure,
      }),
    [light, coarsestPixels, reachMeters],
  );
  const sea = useInstance(
    () => new Sea(ground.shades, detail),
    [ground, detail],
  );

  // Nobody is to fly into mountains that they cannot see
  if (failure) throw failure;

  return { ground, sea };
};
