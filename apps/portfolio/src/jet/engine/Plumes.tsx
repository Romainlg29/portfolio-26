import {
  Afterburner,
  AfterburnerBatch,
  type AfterburnerBatchHandle,
} from "@aeronautic/afterburner/react";
import { useAirframe } from "@aeronautic/controls/react";
import { type FC, useEffect, useMemo, useState } from "react";
import { useQuality } from "@/quality";
import { isCalm } from "@/scene/isCalm";
import { useInstance } from "@/scene/useInstance";
import { ENGINE_SIDES } from "../engines";
import { useLampDepth } from "../useLampDepth";
import { NozzleExits } from "./nozzleExits";
import { NOZZLE } from "./nozzle";
import { HOOKS, PROFILE, SCALES } from "./plumeLook";
import { PlumeView } from "./PlumeView";
import { ReflectedFlames } from "./reflectedFlames";
import { sharePlumes } from "./sharedPlumes";
import { useBurning } from "./useBurning";
import { useFuelBlend } from "./useFuelBlend";
import { useReadyPlumes } from "./useReadyPlumes";
import { useTunnelAir, useTunnelFire } from "./useTunnelFire";

/** The model's exhausts look into their engines. */
const AFT = [0, 0, -1] as const;
/** The engine has its own lag, and its light has none: neither has a plume. */
const RESPONSE_SECONDS = 0;
const EXHAUSTS = { left: "FX_Exhaust_L", right: "FX_Exhaust_R" } as const;

/** The flames of both engines, and all that they light. */
export const Plumes: FC = () => {
  const rig = useAirframe();
  const { tier } = useQuality();
  const view = useInstance(
    () => new PlumeView(SCALES[tier], tier !== "low" && !isCalm()),
    [tier],
  );
  const depth = useLampDepth();
  const flames = useInstance(() => new ReflectedFlames(), []);
  const exits = useInstance(() => new NozzleExits(), []);
  const pass = useMemo(() => view.passBehind(depth.texture), [view, depth]);
  const [batch, setBatch] = useState<AfterburnerBatchHandle | null>(null);
  const air = useTunnelAir();
  const fire = useMemo(
    () => ({ view, depth, flames, exits, air }),
    [view, depth, flames, exits, air],
  );
  const isReady = useReadyPlumes(batch, fire);

  // Before all that has its colours
  useFuelBlend();
  // Before the flames, which take its flash
  useTunnelFire(air, isReady);
  useBurning(fire, isReady);
  useEffect(() => sharePlumes(isReady ? view : null), [view, isReady]);

  return (
    <>
      <primitive object={view.overlay} />
      <primitive object={flames.group} />
      <primitive object={air.puffs.group} />
      <AfterburnerBatch
        ref={setBatch}
        preset="afterburner"
        profile={PROFILE}
        hooks={HOOKS}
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
