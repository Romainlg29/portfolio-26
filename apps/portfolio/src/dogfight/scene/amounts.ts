import type { QualityTier } from "@/quality";
import type { CloudCount } from "./Clouds";

/** What a device has the strength for. */
type Amounts = {
  clouds: CloudCount;
  particles: number;
  smokeEveryMeters: number;
  /** Device pixels a CSS pixel: the sea and the clouds fill all of them */
  maximumPixelRatio: number;
};

export const amounts: Readonly<Record<QualityTier, Amounts>> = {
  high: {
    clouds: { clouds: 130, puffs: 15 },
    particles: 4096,
    smokeEveryMeters: 8,
    maximumPixelRatio: 2,
  },
  medium: {
    clouds: { clouds: 100, puffs: 11 },
    particles: 2560,
    smokeEveryMeters: 11,
    maximumPixelRatio: 1.5,
  },
  low: {
    clouds: { clouds: 70, puffs: 9 },
    particles: 1536,
    smokeEveryMeters: 15,
    maximumPixelRatio: 1.25,
  },
};
