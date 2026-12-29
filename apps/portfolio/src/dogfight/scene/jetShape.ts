import { type CapturedShape, readCapture } from "@aeronautic/core";
import { addressOf } from "@/loading/files";
import { once } from "@/scene/once";

/**
 * How the jet's skin runs, measured from its model by aeronautic's `shape-capture`.
 * The README says how to make it again.
 */
export const loadJetShape = once(async (): Promise<CapturedShape> => {
  const answer = await fetch(addressOf("/models/jet.shape"));

  if (!answer.ok) throw new Error("The shape of the jet could not be loaded");

  return readCapture(await answer.arrayBuffer());
});
