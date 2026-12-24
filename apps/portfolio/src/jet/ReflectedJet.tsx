import { type FC, useEffect, useState } from "react";
import { showOnlyReflected } from "@/hangar";
import { useQuality } from "@/quality";
import { JetBody } from "./JetBody";
import { type JetModel, loadJet } from "./jetModels";

/** The jet in the floor: a lighter one, its parts moving with the other's. */
export const ReflectedJet: FC = () => {
  const { reflectedJetLevel } = useQuality();
  const [model, setModel] = useState<JetModel | null>(null);

  useEffect(() => {
    let isWanted = true;

    void loadJet(reflectedJetLevel).then((jet) => {
      if (!isWanted) return;

      // The scene shows this level too while the hero loads: it needs its own
      const scene = jet.scene.clone(true);

      showOnlyReflected(scene);
      setModel({ ...jet, scene });
    });

    return () => {
      isWanted = false;
    };
  }, [reflectedJetLevel]);

  return model && <JetBody model={model} />;
};
