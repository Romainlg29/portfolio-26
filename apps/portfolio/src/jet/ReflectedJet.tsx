import { type FC, use, useMemo } from "react";
import { showOnlyReflected } from "@/hangar";
import { useQuality } from "@/quality";
import { JetBody } from "./JetBody";
import { loadJet } from "./jetModels";
import { usePaint } from "./usePaint";

/** The jet in the floor: a lighter one, its parts moving with the other's. */
export const ReflectedJet: FC = () => {
  const jet = use(loadJet(useQuality().reflectedJetLevel));
  const model = useMemo(() => {
    // The scene shows this level too while the hero loads: it needs its own
    const scene = jet.scene.clone(true);

    showOnlyReflected(scene);

    return { ...jet, scene };
  }, [jet]);

  usePaint(model.scene);

  return <JetBody model={model} />;
};
