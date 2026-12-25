import type { AfterburnerBatch as Flames } from "@aeronautic/afterburner";
import { Afterburner, AfterburnerBatch } from "@aeronautic/afterburner/react";
import type { Flight } from "@aeronautic/core";
import { useAirframe } from "@aeronautic/controls/react";
import type { FC, Ref } from "react";
import { useQuality } from "@/quality";

/** The model's exhausts look into their engines. */
const AFT = [0, 0, -1] as const;
const EXHAUSTS = ["FX_Exhaust_L", "FX_Exhaust_R"] as const;
const NOZZLE = { nozzleRadiusM: 0.36, pressureRatio: 1.5 };
/** Under full daylight a flame has to hold its own. */
const PROFILE = { exposure: 60 };
const DETAIL_METERS = 150;
const CHEAP_METERS = 500;

type ReheatProps = { flight: Flight; ref: Ref<Flames> };

/** The other jet's flames, by aeronautic: its exhaust as physics has it. */
export const Reheat: FC<ReheatProps> = ({ flight, ref }) => {
  const rig = useAirframe();
  const { tier } = useQuality();

  return (
    <AfterburnerBatch
      ref={ref}
      preset="afterburner"
      profile={PROFILE}
      quality={tier === "high" ? "medium" : "low"}
      haze={false}
      source={flight}
      detailDistanceM={DETAIL_METERS}
      cheapDistanceM={CHEAP_METERS}
    >
      {rig &&
        EXHAUSTS.map((name) => (
          <Afterburner
            key={name}
            target={rig.root.getObjectByName(name) ?? null}
            direction={AFT}
            params={NOZZLE}
          />
        ))}
    </AfterburnerBatch>
  );
};
