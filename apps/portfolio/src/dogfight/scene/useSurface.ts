import { use, useMemo } from "react";
import type { QualityTier } from "@/quality";
import { useInstance } from "@aeronautic/core/react";
import type { Rules } from "../flight/Rules";
import { Ground, loadPictures } from "../ground";
import { amounts } from "./amounts";
import { Sea } from "./Sea";

/** What is under the fight: the land by the rules' own heights, and the sea round it. */
export const useSurface = (
  rules: Rules,
  tier: QualityTier,
): { ground: Ground; sea: Sea } => {
  const pictures = use(loadPictures(tier));
  const { ground: fineness } = amounts[tier];
  const heights = useMemo(() => rules.readGround(), [rules]);
  const ground = useInstance(
    () => new Ground(heights, pictures, fineness),
    [heights, pictures, fineness],
  );
  const sea = useInstance(
    () => new Sea({ shade: ground.shade, square: heights.near }),
    [ground, heights],
  );

  return { ground, sea };
};
