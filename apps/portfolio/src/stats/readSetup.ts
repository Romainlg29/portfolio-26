import type { WebGPURenderer } from "three/webgpu";
import { readQuality } from "@/quality";
import type { Properties } from "./record";

type Backend = {
  isWebGPUBackend?: boolean;
  device?: { adapterInfo?: { vendor?: string; architecture?: string } };
};

/** What the pictures are drawn with. Of the graphics card, only its family. */
export const readSetup = (renderer: WebGPURenderer): Properties => {
  const { isWebGPUBackend, device } = renderer.backend as unknown as Backend;
  const { vendor, architecture } = device?.adapterInfo ?? {};
  const isTouch = matchMedia("(pointer: coarse)").matches;

  return {
    renderer: isWebGPUBackend === true ? "webgpu" : "webgl2",
    quality: readQuality().tier,
    graphics: [vendor, architecture].filter(Boolean).join(" ") || "unknown",
    input: isTouch ? "touch" : "mouse",
  };
};
