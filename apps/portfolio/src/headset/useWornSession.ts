import { type RootStore, useStore } from "@react-three/fiber";
import { useEffect } from "react";
import { isHeadset } from "@/quality/isHeadset";
import { takeGrant } from "./granted";
import type { WornPlace } from "./WornSession";

type Changes = {
  enter?: (() => Promise<void>) | null;
  hasFailed?: boolean;
};

/**
 * On a headset only: fetches what shows a place in it, and has the page offer
 * it. Who comes from another page with the headset on is in it at once.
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

        signal.addEventListener("abort", () => worn.dispose());
        tell({ enter: () => worn.enter() });

        const session = await takeGrant();

        if (session) void worn.enter(session);
      } catch (error) {
        // The page goes on without it
        console.warn("VR did not load.", error);
        tell({ hasFailed: true });
      }
    };

    void fetchPlace();

    return () => {
      listening.abort();
      tell({ enter: null });
    };
  }, [store, createPlace, tell]);
};
