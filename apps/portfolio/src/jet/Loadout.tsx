import { useAirframe } from "@aeronautic/controls/react";
import { useThree } from "@react-three/fiber";
import { type FC, useEffect, useState } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection } from "@/hangar";
import { firstPicture, loadModel } from "@/loading";
import { useRoute } from "@/router";
import { compilePasses } from "@/scene/rehearse";
import { carriedBy, useLoadout } from "./hardpoints";
import { useJetSettings } from "./settings";
import { StoreRack } from "./StoreRack";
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

/** The rack of the jet's model, once the stores are here. */
const useRack = (): StoreRack | null => {
  const rig = useAirframe();
  const areSeen = useAreStoresSeen();
  const isInCockpit = useRoute().station === "cockpit";
  const [rack, setRack] = useState<StoreRack | null>(null);
  const get = useThree((state) => state.get);

  useEffect(() => {
    if (!rig || !areSeen) return;

    let made: StoreRack | null = null;
    let isWanted = true;

    void firstPicture
      .then(() => loadModel("/models/stores.glb"))
      .then(async ({ scene: library }) => {
        if (!isWanted) return;

        const hung = new StoreRack(library, rig.root);
        const { gl, scene, camera } = get();
        const passes = hung.meshes.map((mesh) => ({
          scene: mesh,
          camera,
          target: null,
        }));

        made = hung;
        await compilePasses(gl as unknown as WebGPURenderer, passes, {
          inScene: scene,
          isAll: true,
        });
        if (!isWanted) return;

        rig.root.add(hung.bay, hung.wings);
        setRack(hung);
      });

    return () => {
      isWanted = false;
      made?.dispose();
      setRack(null);
    };
  }, [rig, areSeen, get]);

  useEffect(() => {
    if (!rig || !rack) return;

    // What opens on it may have moved before it came
    rack.bay.visible = isPartSeen(rack.bay.name, openingsOf(rig, isInCockpit));
  }, [rig, rack, isInCockpit]);

  return rack;
};

/** What hangs from the jet's hardpoints. */
export const Loadout: FC = () => {
  const rack = useRack();
  const reflection = useFloorReflection();
  const invalidate = useThree((state) => state.invalidate);
  const assignment = useLoadout((state) => state.assignment);
  const arePylonsFitted = useLoadout((state) => state.arePylonsFitted);

  useEffect(() => {
    if (!rack) return;

    rack.hang(assignment, arePylonsFitted);
    reflection.touch();
    invalidate();
  }, [rack, assignment, arePylonsFitted, reflection, invalidate]);

  return null;
};
