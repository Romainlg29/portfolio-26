import { isHeadset } from "./isHeadset";
import {
  chooseQuality,
  type DeviceProfile,
  type Quality,
  qualityByName,
} from "./quality";

const readDevice = (): DeviceProfile => ({
  isTouch: matchMedia("(pointer: coarse)").matches,
  isHeadset: isHeadset(),
  shortSidePixels: Math.min(screen.width, screen.height),
  pixelRatio: devicePixelRatio,
  processorCores: navigator.hardwareConcurrency,
  memoryGigabytes: (navigator as { deviceMemory?: number }).deviceMemory,
});

let quality: Quality | null = null;

/** This device's quality, chosen once a visit. `?quality=low` overrides it. */
export const readQuality = (): Quality =>
  (quality ??=
    qualityByName(new URLSearchParams(location.search).get("quality")) ??
    chooseQuality(readDevice()));

/** The same, for a component. */
export const useQuality = readQuality;
