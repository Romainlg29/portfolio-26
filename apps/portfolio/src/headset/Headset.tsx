import { useStore } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { useFloorReflection } from "@/hangar";
import { isHeadset } from "@/quality/isHeadset";
import { takeGrant } from "./granted";
import { useHeadset } from "./useHeadset";

/** On a headset only: fetches what shows the hangar in it. */
export const Headset: FC = () => {
  const store = useStore();
  const reflection = useFloorReflection();

  useEffect(() => {
    if (!isHeadset()) return;

    const listening = new AbortController();
    const { signal } = listening;
    const fetchVisit = async (): Promise<void> => {
      try {
        const { HangarVisit } = await import("./HangarVisit");

        if (signal.aborted) return;

        const visit = new HangarVisit({ store, reflection });

        signal.addEventListener("abort", () => visit.dispose());
        useHeadset.setState({ enter: () => visit.enter() });
        if (takeGrant()) void visit.enter();
      } catch (error) {
        // The page goes on without it
        console.warn("VR did not load.", error);
        useHeadset.setState({ hasFailed: true });
      }
    };

    void fetchVisit();

    return () => {
      listening.abort();
      useHeadset.setState({ enter: null });
    };
  }, [store, reflection]);

  return null;
};
