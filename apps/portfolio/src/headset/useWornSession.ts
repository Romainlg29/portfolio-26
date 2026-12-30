import { type RootStore, useStore } from "@react-three/fiber";
import { useEffect } from "react";
import { isHeadset } from "@/quality/isHeadset";
import { takeGrant } from "./granted";
import { handover } from "./handover";
import { windowFrames } from "./windowFrames";
import type { WornPlace } from "./WornSession";

type Changes = {
  enter?: (() => Promise<void>) | null;
  isPreparing?: boolean;
  hasFailed?: boolean;
};

/**
 * On a headset only: fetches what shows a place in it, makes that ready, and has
 * the page offer it. Who comes from another page with the headset on is in it at once.
 * @param createPlace Fetches it. The same function for as long as the place is
 * @param tell Tells the page
 */
export const useWornSession = (
  createPlace: (store: RootStore) => Promise<WornPlace>,
  tell: (changes: Changes) => void,
): void => {
  const store = useStore();

  useEffect(() => {
    if (!isHeadset()) return;

    windowFrames.watch();

    const listening = new AbortController();
    const { signal } = listening;
    const fetchPlace = async (): Promise<void> => {
      try {
        const [{ WornSession }, place] = await Promise.all([
          import("./WornSession"),
          createPlace(store),
        ]);

        if (signal.aborted) return;

        const worn = new WornSession(store, place);

        worn.onFrame = handover.tellFrame;
        worn.onLeave = handover.tellLeft;
        signal.addEventListener("abort", () => worn.dispose());

        const session = await takeGrant();

        if (session) void worn.enter(session);
        else {
          tell({ isPreparing: true });
          await worn.rehearse();
        }
        if (signal.aborted) return;

        signal.addEventListener("abort", handover.offer(worn));
        tell({ enter: () => worn.enter(), isPreparing: false });
      } catch (error) {
        // The page goes on without it
        console.warn("VR did not load.", error);
        tell({ hasFailed: true, isPreparing: false });
      }
    };

    void fetchPlace();

    return () => {
      listening.abort();
      tell({ enter: null, isPreparing: false });
    };
  }, [store, createPlace, tell]);
};
