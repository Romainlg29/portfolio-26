import { isHeadset } from "@/quality/isHeadset";

/**
 * Whether the land has its buildings. A headset has to keep up with the head, and
 * none has been flown over a town yet: there the address asks for them, by
 * `?buildings`.
 */
export const drawsBuildings = (): boolean =>
  !isHeadset() || new URL(location.href).searchParams.has("buildings");
