import type { SceneBackdrop } from "@aeronautic/core";
import {
  DataTexture,
  DepthTexture,
  FloatType,
  RedFormat,
  type Texture,
} from "three";
import { texture } from "three/tsl";
import { isHeadset } from "@/quality/isHeadset";

/** One depth for all of the picture. A `DepthTexture` cannot be given its own. */
const createDepth = (depth: number): Texture => {
  const everywhere = new DataTexture(
    new Float32Array([depth]),
    1,
    1,
    RedFormat,
    FloatType,
  );

  everywhere.needsUpdate = true;

  return everywhere;
};

/** As far as can be, by how the picture's depths are kept. */
const FAR = createDepth(1);
const REVERSED_FAR = createDepth(0);

/**
 * What aeronautic's smoke is to end at: how far off what is solid is, in the
 * frame that is drawn. `CloudView` draws that first, by itself, and puts its
 * depth here. By itself aeronautic would copy the depth anew in each frame, and
 * on a headset that copy is empty (`fitHeadset`): smoke would be over the cockpit.
 *
 * In VR there is no such picture. `nothingSolid` says so, and what asks for it is
 * hidden by the depth itself (`testDepth`).
 */
export const solidScene = {
  depth: texture(new DepthTexture(1, 1, FloatType)),
} as unknown as SceneBackdrop;

/**
 * `solidScene`, for effects that aeronautic can draw for both eyes of a headset by
 * itself. It does so only where it is given no such picture.
 */
export const backdropForEyes = (): SceneBackdrop | undefined =>
  isHeadset() ? undefined : solidScene;

/**
 * Has nothing that is solid be told of any more.
 * @param isReversed Whether what is far has the small depths
 * @hot
 */
export const nothingSolid = (isReversed: boolean): void => {
  (solidScene.depth as unknown as { value: Texture }).value = isReversed
    ? REVERSED_FAR
    : FAR;
};
