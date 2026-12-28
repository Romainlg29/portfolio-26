import { uniform } from "three/tsl";
import type { WebGPURenderer } from "three/webgpu";

/** What is left with the lights out: too little to be seen, even of the sun. */
const LEAST = 0.0005;

/**
 * How much brighter the screens glow than they would, for them to look the same
 * however little light the picture is shown in.
 */
export const screenGlow = uniform(1);

/**
 * Leaves a share of the light in all that is drawn, but for the screens. It is
 * the picture that is shown darker, so whatever is in it goes dark alike, and
 * nothing is worked out again.
 * @param exposure The picture's, in full light
 * @param share From 0, where only the screens are seen, to 1
 * @hot
 */
export const leaveLight = (
  renderer: Pick<WebGPURenderer, "toneMappingExposure">,
  exposure: number,
  share: number,
): void => {
  // By as many stops each time: to the eye it then goes evenly
  const left = LEAST ** (1 - share);

  renderer.toneMappingExposure = exposure * left;
  screenGlow.value = 1 / left;
};
