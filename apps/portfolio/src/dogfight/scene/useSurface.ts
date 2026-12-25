import { useInstance } from "@aeronautic/core/react";
import { useMemo, useState } from "react";
import { addressOf } from "@/loading";
import type { QualityTier } from "@/quality";
import type { Rules } from "../flight/Rules";
import { Ground } from "../ground";
import { amounts } from "./amounts";
import { Sea } from "./Sea";

const TILES = "/tiles/ground/tileset.json";

/** What is under the fight: the land by the rules' own heights, and the sea round it. */
export const useSurface = (
  rules: Rules,
  tier: QualityTier,
): { ground: Ground; sea: Sea } => {
  const { groundPixels: coarsestPixels, sea: detail } = amounts[tier];
  const [failure, setFailure] = useState<Error | null>(null);
  const heights = useMemo(() => rules.readGround(), [rules]);
  const ground = useInstance(
    () =>
      new Ground({
        heights,
        address: addressOf(TILES),
        coarsestPixels,
        onFailure: setFailure,
      }),
    [heights, coarsestPixels],
  );
  const sea = useInstance(
    () => new Sea({ shade: ground.shade, square: heights.near }, detail),
    [ground, heights, detail],
  );

  // Nobody is to fly into mountains that they cannot see
  if (failure) throw failure;

  return { ground, sea };
};
