import type { Flight } from "@aeronautic/core";
import { useInstance } from "@aeronautic/core/react";
import type { QualityTier } from "@/quality";
import type { Theatre } from "../replay/Theatre";
import { amountsOf } from "./amounts";
import { FlareSmoke } from "./FlareSmoke";
import { useSmokeClearing } from "./useSmokeClearing";

/** The smoke of a jet's flares, to be in the scene with its `mesh`. */
export const useFlareSmoke = (
  tier: QualityTier,
  flight: Flight,
  theatre: Theatre,
): FlareSmoke => {
  const smoke = useInstance(
    () => new FlareSmoke(amountsOf(tier).flareSmoke, flight),
    [tier, flight],
    (made) => made.free(),
  );

  useSmokeClearing(smoke, theatre);

  return smoke;
};
