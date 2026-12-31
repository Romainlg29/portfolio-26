import type { AfterburnerBatch as Flames } from "@aeronautic/afterburner";
import {
  Afterburner,
  AfterburnerBatch,
  type AfterburnerHandle,
} from "@aeronautic/afterburner/react";
import type { Flight } from "@aeronautic/core";
import { useAirframe } from "@aeronautic/controls/react";
import { useFrame } from "@react-three/fiber";
import { type FC, type Ref, useMemo, useRef } from "react";
import { UNLIT_FLAMES } from "@/jet/engine/unlitFlames";
import { useQuality } from "@/quality";
import { AFTER_JETS } from "./frames";
import { useNearVolumes } from "./NearVolumesScope";

/** The model's exhausts look into their engines. */
const AFT = [0, 0, -1] as const;
const EXHAUSTS = ["FX_Exhaust_L", "FX_Exhaust_R"] as const;
const NOZZLE = { nozzleRadiusMeters: 0.36, pressureRatio: 1.5 };
/** Under full daylight a flame has to hold its own. */
const EXPOSURE = 60;
const DETAIL_METERS = 150;
const CHEAP_METERS = 500;

type ReheatProps = {
  flight: Flight;
  /** Each engine's own, the left one first */
  throttles: readonly number[];
  ref: Ref<Flames>;
};

/** The other jet's flames, by aeronautic: its exhaust as physics has it. */
export const Reheat: FC<ReheatProps> = ({ flight, throttles, ref }) => {
  const rig = useAirframe();
  const { tier } = useQuality();
  const volumes = useNearVolumes();
  const engines = useRef<(AfterburnerHandle | null)[]>([]);
  const keepers = useMemo(
    () =>
      EXHAUSTS.map((_name, index) => (engine: AfterburnerHandle | null) => {
        engines.current[index] = engine;
      }),
    [],
  );

  // One can be out while the other burns
  useFrame(() => {
    for (let index = 0; index < EXHAUSTS.length; index += 1) {
      const engine = engines.current[index];

      if (engine) engine.throttle = throttles[index]!;
    }
  }, AFTER_JETS);

  return (
    <AfterburnerBatch
      ref={ref}
      preset="afterburner"
      exposure={EXPOSURE}
      quality={UNLIT_FLAMES[tier === "high" ? "medium" : "low"]}
      haze={false}
      flight={flight}
      pass={volumes?.pass ?? null}
      detailDistanceMeters={DETAIL_METERS}
      cheapDistanceMeters={CHEAP_METERS}
    >
      {EXHAUSTS.map((name, index) => (
        <Afterburner
          key={name}
          target={rig.root.getObjectByName(name) ?? null}
          direction={AFT}
          throttle={0}
          ref={keepers[index]!}
          {...NOZZLE}
        />
      ))}
    </AfterburnerBatch>
  );
};
