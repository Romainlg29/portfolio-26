import type { WebGPURenderer } from "three/webgpu";
import { readSetup } from "@/stats/readSetup";
import { record } from "@/stats/record";
import { watchFrames } from "@/stats/watchFrames";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { watchFights } from "./watchFights";

/** The frames are told of by stage, apart from those of the hangar. */
const stages = {
  read: () => `dogfight-${useDogfight.getState().stage}`,
  subscribe: (listener: () => void) => useDogfight.subscribe(listener),
};

/**
 * Counts what is done in the dogfight and how it runs. It only listens:
 * nothing of the fight knows that it is counted.
 * @returns How to stop
 */
export const startStats = (
  dogfight: Dogfight,
  renderer: WebGPURenderer,
): (() => void) => {
  const setup = readSetup(renderer);

  record("dogfight-ready", {
    load_seconds: Math.round(performance.now() / 10) / 100,
    ...setup,
  });

  const stops = [watchFrames(setup, stages), watchFights(dogfight)];

  return () => {
    for (const stop of stops) stop();
  };
};
