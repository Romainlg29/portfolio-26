import type { Object3D } from "three";
import { isHeadset } from "@/quality/isHeadset";
import { isInVr } from "../vr/useVr";

/**
 * Shows the glare of a light but on a headset's flat page. It is hidden by a copy
 * of the depth, which there is empty (`fitHeadset`): it would shine through the
 * cockpit. In VR aeronautic has the depth itself hide it, for each eye.
 * @hot
 */
export const showGlare = (glare: Object3D): void => {
  glare.visible = isInVr() || !isHeadset();
};
