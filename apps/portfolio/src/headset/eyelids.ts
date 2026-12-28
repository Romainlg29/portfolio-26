import { Dimmer } from "@/scene/Dimmer";
import { isWorn } from "./useHeadset";

const SHUT_SECONDS = 0.2;
const OPEN_SECONDS = 0.35;

/**
 * What the page's own dark is in a headset, which shows nothing of the page:
 * whoever is taken elsewhere shuts their eyes, and is never flown there.
 */
export const eyelids = new Dimmer(1);

export const shutEyes = (): void => {
  if (isWorn()) eyelids.turnTo(0, SHUT_SECONDS);
};

export const openEyes = (): void => {
  if (isWorn()) eyelids.turnTo(1, OPEN_SECONDS);
};
