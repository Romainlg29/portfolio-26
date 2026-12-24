import { bakedModel, showReflected } from "@/hangar";
import { once } from "@/scene/once";
import { type DeskParts, readDesk } from "./deskParts";

/** The desk, dressed in its baked light, and its parts. */
export const loadDesk = once(async (): Promise<DeskParts> => {
  const parts = readDesk(await bakedModel("/models/desk.glb"));

  showReflected(parts.body);

  return parts;
});
