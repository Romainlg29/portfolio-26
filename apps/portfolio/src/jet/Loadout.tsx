import { useAirframe } from "@aeronautic/controls/react";
import { useThree } from "@react-three/fiber";
import { type FC, useEffect, useState } from "react";
import type { Object3D } from "three";
import { useFloorReflection } from "@/hangar";
import { firstPicture, loadModel } from "@/loading";
import { useRoute } from "@/router";
import { once } from "@/scene/once";
import { carriedBy, useLoadout } from "./hardpoints";
import { useJetSettings } from "./settings";
import { StoreRack } from "./StoreRack";
import { usePrepareOnJet } from "./usePrepareOnJet";
import { openingsOf } from "./useOpenings";
import { isPartSeen } from "./visibleParts";

/** Whether what hangs from the jet can be seen: its models wait until then. */
const useAreStoresSeen = (): boolean => {
  const isBayOpen = useJetSettings((state) => state.isBayOpen);
  const isAnyUnderWing = useLoadout(
    ({ assignment, arePylonsFitted }) =>
      arePylonsFitted || carriedBy(assignment, "wing").length > 0,
  );
  const isBeside = useRoute().station === "jet";
  const [wereSeen, setWereSeen] = useState(false);

  // Or once they may be, for the bay to open on what is already there
  if (!wereSeen && (isBeside || isBayOpen || isAnyUnderWing)) setWereSeen(true);

  return wereSeen;
};

/** One for the page: each model of the jet takes it from the last. */
const loadRack = once(async () => {
  const { scene: library } = await loadModel("/models/stores.glb");

  return new StoreRack(library);
});

/** The rack, once the stores are here and all that draws them is made. */
const useReadyRack = (): StoreRack | null => {
  const areSeen = useAreStoresSeen();
  const prepare = usePrepareOnJet();
  const [rack, setRack] = useState<StoreRack | null>(null);

  useEffect(() => {
    if (!areSeen) return;

    let isWanted = true;

    void firstPicture.then(loadRack).then(async (loaded) => {
      if (!isWanted) return;
      await prepare([loaded.bay, loaded.wings]);
      if (isWanted) setRack(loaded);
    });

    return () => {
      isWanted = false;
    };
  }, [areSeen, prepare]);

  return rack;
};

/** What hangs from the jet's hardpoints. */
export const Loadout: FC = () => {
  const rig = useAirframe();
  const rack = useReadyRack();
  const reflection = useFloorReflection();
  const invalidate = useThree((state) => state.invalidate);
  const isInCockpit = useRoute().station === "cockpit";
  const assignment = useLoadout((state) => state.assignment);
  const arePylonsFitted = useLoadout((state) => state.arePylonsFitted);
  const jet: Object3D | null = rig?.root ?? null;

  useEffect(() => {
    if (!rack || !jet) return;

    rack.moveTo(jet);
    rack.hang(assignment, arePylonsFitted);
    reflection.touch();
    invalidate();
  }, [rack, jet, assignment, arePylonsFitted, reflection, invalidate]);

  useEffect(() => {
    if (!rig || !rack) return;

    // What opens on it may have moved before it came
    rack.bay.visible = isPartSeen(rack.bay.name, openingsOf(rig, isInCockpit));
  }, [rig, rack, isInCockpit]);

  return null;
};
