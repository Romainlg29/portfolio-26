import { type FC, lazy, Suspense } from "react";
import { useJetSettings } from "./settings";

/** Fetched with the first switch: most visits never turn a light on. */
const JetLamps = lazy(async () => {
  const { JetLamps: lamps } = await import("./JetLamps");

  return { default: lamps };
});

/** The jet's position lights, beacons and landing lights, as they are set. */
export const JetLights: FC = () => {
  const isAnyOn = useJetSettings(({ lights }) =>
    Object.values(lights).some(Boolean),
  );

  return isAnyOn ? (
    <Suspense fallback={null}>
      <JetLamps />
    </Suspense>
  ) : null;
};
