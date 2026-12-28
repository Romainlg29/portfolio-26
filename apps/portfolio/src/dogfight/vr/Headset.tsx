import { useStore } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { takeGrant } from "@/headset/granted";
import { isHeadset } from "@/quality/isHeadset";
import type { Dogfight } from "../combat/Dogfight";
import type { HeadUpDisplay } from "../hud/HeadUpDisplay";
import { useVr } from "./useVr";

type HeadsetProps = { dogfight: Dogfight; display: HeadUpDisplay };

/** On a headset only: fetches what shows the fight in it. */
export const Headset: FC<HeadsetProps> = ({ dogfight, display }) => {
  const store = useStore();

  useEffect(() => {
    if (!isHeadset()) return;

    const listening = new AbortController();
    const { signal } = listening;
    const fetchVr = async (): Promise<void> => {
      try {
        const { VrFlight } = await import("./VrFlight");

        if (signal.aborted) return;

        const flight = new VrFlight({ store, dogfight, display });

        signal.addEventListener("abort", () => flight.dispose());
        useVr.setState({ enter: () => flight.enter() });

        const session = await takeGrant();

        if (session) void flight.enter(session);
      } catch (error) {
        // The page goes on without it
        console.warn("VR did not load.", error);
        useVr.setState({ hasFailed: true });
      }
    };

    void fetchVr();

    return () => {
      listening.abort();
      useVr.setState({ enter: null });
    };
  }, [store, dogfight, display]);

  return null;
};
