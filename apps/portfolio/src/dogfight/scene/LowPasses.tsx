import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { useQuality } from "@/quality";
import type { Dogfight } from "../combat/Dogfight";
import type { Theatre } from "../replay/Theatre";
import { drawsSmoke } from "../vr/wornDetail";
import { amountsOf } from "./amounts";
import { AT_ONCE } from "./frames";
import type { Particles } from "./Particles";
import { SeaSkimming } from "./SeaSkimming";
import { hasExtra } from "./useExtras";

type LowPassesProps = {
  theatre: Theatre;
  dogfight: Dogfight;
  particles: Particles;
};

/** What low jets do to the sea, now or in a replay. */
export const LowPasses: FC<LowPassesProps> = ({
  dogfight: { rules },
  theatre,
  particles,
}) => {
  const { tier } = useQuality();
  const { skimming: amount } = amountsOf(tier);
  const sea = useInstance(
    () =>
      new SeaSkimming(particles, (x, z) => rules.groundHeight(x, z), amount),
    [particles, rules, amount],
  );

  useEffect(
    () => theatre.listen({ onCut: () => sea.forget(), onEvent: () => {} }),
    [theatre, sea],
  );

  useFrame(() => {
    if (!drawsSmoke()) return;

    sea.hasSpray = hasExtra("spray");
    sea.follow(theatre.shown, theatre.passedSeconds, !theatre.isOutside);
  }, AT_ONCE);

  return <primitive object={sea} />;
};
