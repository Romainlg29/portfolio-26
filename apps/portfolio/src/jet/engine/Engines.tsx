import { useEngine } from "@aeronautic/controls/react";
import { useFrame, useThree } from "@react-three/fiber";
import { type FC, lazy, Suspense, useEffect, useRef } from "react";
import { useIsWarm } from "@/loading";
import { engineReadings, turnEngines, useEngines } from "../engines";

/** Fetched after the first picture: most visits never light an engine. */
const Plumes = lazy(async () => {
  const { Plumes: plumes } = await import("./Plumes");

  return { default: plumes };
});

/** How the rig's engines read their throttle: what is spooled, not the lever. */
export const SPOOLED = { throttle: () => engineReadings.throttle };

/** Less than this a nozzle does not visibly open. */
const LEAST_CHANGE = 0.0005;

/** Has the engine it is in read its throttle again, as the flight stays still. */
export const NozzleFollower: FC = () => {
  const engine = useEngine();
  const last = useRef(0);

  useFrame(() => {
    if (Math.abs(engineReadings.throttle - last.current) < LEAST_CHANGE) return;

    last.current = engineReadings.throttle;
    engine?.refresh();
  });

  return null;
};

/** Turns the engines while they are not off, and asks for the frames. */
export const EngineRunner: FC = () => {
  const invalidate = useThree((state) => state.invalidate);
  const lastKelvins = useRef(0);

  useEffect(() => useEngines.subscribe(() => invalidate()), [invalidate]);

  useFrame((_state, deltaSeconds) => {
    if (useEngines.getState().phase === "off") return;

    turnEngines(deltaSeconds);

    const { exhaustKelvins, reheatShare } = engineReadings;
    const isSteady = Math.abs(exhaustKelvins - lastKelvins.current) < 0.05;

    lastKelvins.current = exhaustKelvins;
    // A dry engine that is settled looks the same from frame to frame
    if (!isSteady || reheatShare > 0) invalidate();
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
