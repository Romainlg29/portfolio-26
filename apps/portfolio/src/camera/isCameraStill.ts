import { isWorn } from "@/headset/useHeadset";
import { isCalm } from "@/scene/isCalm";

/**
 * Whether the camera goes from a place to another in the dark, and never flies
 * or shakes: for who asked for less motion, and in a headset, where only the
 * wearer's own head may move what they see.
 */
export const isCameraStill = (): boolean => isCalm() || isWorn();
