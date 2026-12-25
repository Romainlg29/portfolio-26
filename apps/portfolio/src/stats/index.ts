import type { WebGPURenderer } from "three/webgpu";
import { readSetup } from "./readSetup";
import { watchCockpit } from "./watchCockpit";
import { watchFrames } from "./watchFrames";
import { watchJet } from "./watchJet";
import { watchLoading } from "./watchLoading";
import { watchVisit } from "./watchVisit";

/**
 * Counts what is done in the hangar and how it runs, for the analytics. It
 * only listens to the stores: nothing of the site knows that it is counted.
 * @returns How to stop
 */
export const startStats = (renderer: WebGPURenderer): (() => void) => {
  const setup = readSetup(renderer);
  const stops = [
    watchLoading(setup),
    watchFrames(setup),
    watchVisit(),
    watchJet(),
    watchCockpit(),
  ];

  return () => {
    for (const stop of stops) stop();
  };
};
