import { useInstance } from "@aeronautic/core/react";
import { useState } from "react";
import { addressOf } from "@/loading";
import type { QualityTier } from "@/quality";
import { drawsBuildings } from "../drawsBuildings";
import type { Rules } from "../flight/Rules";
import { Ground } from "../ground";
import { amounts } from "./amounts";
import { Sea } from "./Sea";

const TILES = "/tiles/ground/tileset.json";
const BUILDINGS = "/tiles/buildings/index.json";

/** What is under the fight: the island by the rules' own heights, and the sea round it. */
export const useSurface = (
  rules: Rules,
  tier: QualityTier,
): { ground: Ground; sea: Sea } => {
  const {
    groundPixels: coarsestPixels,
    shadeStride,
    buildingMeters: reachMeters,
    sea: detail,
  } = amounts[tier];
  const [failure, setFailure] = useState<Error | null>(null);
  const ground = useInstance(
    () =>
      new Ground({
        // Not kept: it is a lot, and the shades have what they need of it
        heights: rules.readGround(shadeStride),
        address: addressOf(TILES),
        coarsestPixels,
        buildings: drawsBuildings()
          ? { address: addressOf(BUILDINGS), reachMeters }
          : null,
        onFailure: setFailure,
      }),
    [rules, shadeStride, coarsestPixels, reachMeters],
  );
  const sea = useInstance(
    () => new Sea(ground.shades, detail),
    [ground, detail],
  );

  // Nobody is to fly into mountains that they cannot see
  if (failure) throw failure;

  return { ground, sea };
};
