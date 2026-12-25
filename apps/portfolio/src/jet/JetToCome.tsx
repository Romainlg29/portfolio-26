import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { warmUp } from "@/loading";
import { useQuality } from "@/quality";
import { compilePasses } from "@/scene/rehearse";
import { usePrepareOnJet } from "./usePrepareOnJet";

/**
 * Gets ready what will draw the finer jets, their stores and what they see,
 * before any of their files is asked for: they are shown once they are here.
 */
export const JetToCome: FC = () => {
  const get = useThree((state) => state.get);
  const prepare = usePrepareOnJet();
  const { tier } = useQuality();

  useEffect(() => {
    void warmUp(async () => {
      const { createJetStandIn, createStoresStandIn, createThermalStandIn } =
        await import("./standIns");

      await prepare([createJetStandIn(), createStoresStandIn()]);
      // Drawn by hand for a device short of power
      if (tier === "low") return;

      const renderer = get().renderer as WebGPURenderer;
      const view = createThermalStandIn();

      await compilePasses(renderer, [view.pass], {
        isAll: true,
      });
      view.dispose();
    });
  }, [get, prepare, tier]);

  return null;
};
