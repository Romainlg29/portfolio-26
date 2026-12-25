import { type FC, lazy, Suspense } from "react";
import { useIsWarm } from "@/loading";
import { useJetSettings } from "./settings";

/** Fetched after the first picture: most visits never turn a light on. */
const JetLamps = lazy(async () => {
  const { JetLamps: lamps } = await import("./JetLamps");

  return { default: lamps };
});

/** The jet's position lights, beacons and landing lights, as they are set. */
export const JetLights: FC = () => {
  const isWarm = useIsWarm();
  const isAnyOn = useJetSettings(({ lights }) =>
    Object.values(lights).some(Boolean),
  );

  return isWarm || isAnyOn ? (
    <Suspense fallback={null}>
      <JetLamps />
    </Suspense>
  ) : null;
};
