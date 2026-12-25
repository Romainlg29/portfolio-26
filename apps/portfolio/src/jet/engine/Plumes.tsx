import {
  Afterburner,
  AfterburnerBatch,
  type AfterburnerBatchHandle,
} from "@aeronautic/afterburner/react";
import { useAirframe } from "@aeronautic/controls/react";
import { type FC, useEffect, useMemo, useState } from "react";
import { type QualityTier, useQuality } from "@/quality";
import { useInstance } from "@/scene/useInstance";
import { ENGINE_SIDES } from "../engines";
import { useLampDepth } from "../useLampDepth";
import { NozzleExits } from "./nozzleExits";
import { PlumeView } from "./PlumeView";
import { ReflectedFlames } from "./reflectedFlames";
import { sharePlumes } from "./sharedPlumes";
import { useBurning } from "./useBurning";
import { useReadyPlumes } from "./useReadyPlumes";

/** Of the window's size, how large the plumes are marched. */
const SCALES: Readonly<Record<QualityTier, number>> = {
  high: 0.5,
  medium: 0.4,
  low: 0.35,
};
/**
 * This jet's nozzles in reheat: their radius, gas that leaves well above the
 * air's pressure, for its diamonds, and a little more of a flame's own blue.
 */
const NOZZLE = {
  nozzleRadiusM: 0.36,
  pressureRatio: 1.7,
  sootPerM: 0.55,
  bandStrength: 0.15,
};
/** The model's exhausts look into their engines. */
const AFT = [0, 0, -1] as const;
/**
 * An eye that has the hangar's lamps in it: the flames are held back, and end
 * where a photograph loses them.
 */
const PROFILE = {
  exposure: 20,
  dryGlow: 0.035,
  coreScale: 0.58,
  spreadScale: 0.8,
  shockRelaxation: 1.1,
  shockPersistence: 1.6,
};
/** The engine has its own lag. */
const RESPONSE_SECONDS = 0.04;
const EXHAUSTS = { left: "FX_Exhaust_L", right: "FX_Exhaust_R" } as const;

/** The flames of both engines, and all that they light. */
export const Plumes: FC = () => {
  const rig = useAirframe();
  const { tier } = useQuality();
  const view = useInstance(() => new PlumeView(SCALES[tier]), [tier]);
  const depth = useLampDepth();
  const flames = useInstance(() => new ReflectedFlames(), []);
  const exits = useInstance(() => new NozzleExits(), []);
  const pass = useMemo(() => view.passBehind(depth.texture), [view, depth]);
  const [batch, setBatch] = useState<AfterburnerBatchHandle | null>(null);
  const fire = useMemo(
    () => ({ view, depth, flames, exits }),
    [view, depth, flames, exits],
  );
  const isReady = useReadyPlumes(batch, fire);

  useBurning(fire, isReady);
  useEffect(() => sharePlumes(isReady ? view : null), [view, isReady]);

  return (
    <>
      <primitive object={view.overlay} />
      <primitive object={flames.group} />
      <AfterburnerBatch
        ref={setBatch}
        preset="afterburner"
        profile={PROFILE}
        pass={pass}
        quality={tier}
        haze={false}
        source={null}
        responseS={RESPONSE_SECONDS}
      >
        {ENGINE_SIDES.map((side) => (
          <Afterburner
            key={side}
            ref={exits[side].plume}
            target={rig?.root.getObjectByName(EXHAUSTS[side]) ?? null}
            direction={AFT}
            params={NOZZLE}
            throttle={0}
          />
        ))}
      </AfterburnerBatch>
    </>
  );
};
