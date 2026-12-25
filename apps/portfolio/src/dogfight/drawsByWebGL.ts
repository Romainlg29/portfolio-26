import { isHeadset } from "@/quality/isHeadset";

/**
 * Whether WebGL is asked for from the start: by the address, or on a headset,
 * whose browser has shown WebGL in VR for years and WebGPU only just.
 */
export const drawsByWebGL = (): boolean =>
  isHeadset() ||
  new URL(location.href).searchParams.get("renderer") === "webgl";
