import { useAirframe } from "@aeronautic/controls/react";
import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { loadModel } from "@/loading";
import { loadoutNamed } from "./loadouts";
import { useJetSettings } from "./settings";
import { hangStores } from "./stores";

/** What hangs in the bay. Its models are only fetched once the bay opens. */
export const Loadout: FC = () => {
  const rig = useAirframe();
  const invalidate = useThree((state) => state.invalidate);
  const { stores } = loadoutNamed(useJetSettings((state) => state.loadout));
  const isBayOpen = useJetSettings((state) => state.isBayOpen);

  useEffect(() => {
    if (!rig || !isBayOpen || stores.length === 0) return;

    let remove = (): void => undefined;
    let isWanted = true;

    void loadModel("/models/stores.glb").then(({ scene }) => {
      if (!isWanted) return;

      const group = hangStores(scene, rig.root, stores);

      rig.root.add(group);
      remove = () => group.removeFromParent();
      invalidate();
    });

    return () => {
      isWanted = false;
      remove();
      invalidate();
    };
  }, [rig, isBayOpen, stores, invalidate]);

  return null;
};
