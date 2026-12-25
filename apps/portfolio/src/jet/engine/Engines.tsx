import { useAirframeEngine } from "@aeronautic/controls/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, lazy, Suspense, useEffect, useRef } from "react";
import { useIsWarm } from "@/loading";
import {
  type EnginePhase,
  engineReadings,
  type EngineSide,
  turnEngines,
  useEngines,
} from "../engines";
import { runPower, usePower } from "../power";

/** Fetched after the first picture: most visits never light an engine. */
const Plumes = lazy(async () => {
  const { Plumes: plumes } = await import("./Plumes");

  return { default: plumes };
});

/** How the rig's engines read their throttle: what is spooled, not the lever. */
export const SPOOLED = {
  left: () => engineReadings.left.throttle,
  right: () => engineReadings.right.throttle,
} as const;

/** Less than this a nozzle does not visibly open. */
const LEAST_CHANGE = 0.0005;

/** Has the engine it is in read its throttle again, as the flight stays still. */
export const NozzleFollower: FC<{ side: EngineSide }> = ({ side }) => {
  const engine = useAirframeEngine();
  const last = useRef(0);

  useFrame(() => {
    const { throttle } = engineReadings[side];

    if (Math.abs(throttle - last.current) < LEAST_CHANGE) return;

    last.current = throttle;
    engine?.refresh();
  });

  return null;
};

const isOnItsWay = (phase: EnginePhase): boolean =>
  phase === "starting" || phase === "stopping";

/** Turns the engines and what feeds them, and asks for the frames. */
export const EngineRunner: FC = () => {
  const invalidate = useThree((state) => state.invalidate);
  const lastKelvins = useRef(0);

  useEffect(() => useEngines.subscribe(() => invalidate()), [invalidate]);
  useEffect(() => usePower.subscribe(() => invalidate()), [invalidate]);

  useFrame((_state, deltaSeconds) => {
    const { phase, phases } = useEngines.getState();

    if (runPower(deltaSeconds)) invalidate();
    if (phase === "off") return;

    turnEngines(deltaSeconds);

    const { left, right, reheatShare } = engineReadings;
    const kelvins = left.exhaustKelvins + right.exhaustKelvins;
    const isSteady = Math.abs(kelvins - lastKelvins.current) < 0.05;

    lastKelvins.current = kelvins;

    // A cold engine turns for a while before its exhaust warms: that is not rest
    const isSpooling = isOnItsWay(phases.left) || isOnItsWay(phases.right);

    // Dry engines that are settled look the same from frame to frame
    if (isSpooling || !isSteady || reheatShare > 0) invalidate();
  });

  return null;
};

/** What comes out of the engines, for the jet it is put in. */
export const EnginePlumes: FC = () => {
  const isWarm = useIsWarm();
  const isOn = useEngines(({ phase }) => phase !== "off");

  return isWarm || isOn ? (
    <Suspense fallback={null}>
      <Plumes />
    </Suspense>
  ) : null;
};
