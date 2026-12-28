import type { AfterburnerBatch } from "@aeronautic/afterburner";
import { isHeadset } from "@/quality/isHeadset";

/**
 * Has flames be hidden by what is before them on a headset too. Aeronautic hides
 * them by a copy of the picture's depth, which there is always empty
 * (`fitHeadset`): they would be drawn over the cockpit.
 *
 * To be called in each frame: a batch makes a new material when it is set anew.
 * @hot
 */
export const testFlames = ({ mesh }: AfterburnerBatch): void => {
  const { material } = mesh;

  if (!material.depthTest && isHeadset()) material.depthTest = true;
};
