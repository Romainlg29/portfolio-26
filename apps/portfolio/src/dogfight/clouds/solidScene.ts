import type { SceneBackdrop } from "@aeronautic/core";
import { DepthTexture, FloatType } from "three";
import { texture } from "three/tsl";

/**
 * What aeronautic's smoke is to end at: how far off what is solid is, in the
 * frame that is drawn. `CloudView` draws that first, by itself, and puts its
 * depth here. By itself aeronautic would copy the depth anew in each frame, and
 * on a headset that copy is empty (`fitHeadset`): smoke would be over the cockpit.
 *
 * In VR there is no such picture, so nothing that is seen there may ask for it.
 */
export const solidScene = {
  depth: texture(new DepthTexture(1, 1, FloatType)),
} as unknown as SceneBackdrop;
