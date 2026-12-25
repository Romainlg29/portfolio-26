import { type FC, lazy, Suspense } from "react";
import { useIsWarm } from "@/loading";
import { useQuality } from "@/quality";
import { useRoute } from "@/router";
import { useEngines } from "../engines";
import { useSharedPlumes } from "./sharedPlumes";

const NozzlePicture = lazy(async () => {
  const { NozzlePicture: picture } = await import("./NozzlePicture");

  return { default: picture };
});

/**
 * A camera on the nozzles, on the left monitor: while the engines run and the
 * visitor is at the test bench, for the jet turns its back to neither. A
 * device short of power has none: it would draw the jet twice.
 */
export const EngineCamera: FC = () => {
  const { tier } = useQuality();
  const { station, page } = useRoute();
  const isWarm = useIsWarm();
  const isOn = useEngines(({ phase }) => phase !== "off");
  const plumes = useSharedPlumes((state) => state.view);

  if (tier === "low" || plumes === null || !(isWarm || isOn)) return null;

  return (
    <Suspense fallback={null}>
      <NozzlePicture
        plumes={plumes}
        isShown={isOn && station === "console" && page === "aircraft"}
      />
    </Suspense>
  );
};
