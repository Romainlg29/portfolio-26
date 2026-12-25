import type { QualityTier } from "@/quality";
import type { GroundFineness } from "../ground";
import type { CloudCount } from "./Clouds";

/** What a device has the strength for. */
export type Amounts = {
  clouds: CloudCount;
  particles: number;
  ground: GroundFineness;
  smokeEveryMeters: number;
  /**
   * Whether `WingVapour` is drawn: worked out along the way of every look
   * through it, it is too much for a phone, where `Effects` has particles
   */
  hasWingVapour: boolean;
  /** Device pixels a CSS pixel: the sea and the clouds fill all of them */
  maximumPixelRatio: number;
};

export const amounts: Readonly<Record<QualityTier, Amounts>> = {
  high: {
    clouds: { clouds: 130, puffs: 15 },
    particles: 4096,
    ground: { near: 6, far: 28 },
    smokeEveryMeters: 8,
    hasWingVapour: true,
    maximumPixelRatio: 2,
  },
  medium: {
    clouds: { clouds: 100, puffs: 11 },
    particles: 2560,
    ground: { near: 12, far: 60 },
    smokeEveryMeters: 11,
    hasWingVapour: false,
    maximumPixelRatio: 1.5,
  },
  low: {
    clouds: { clouds: 70, puffs: 9 },
    particles: 1536,
    ground: { near: 18, far: 80 },
    smokeEveryMeters: 15,
    hasWingVapour: false,
    maximumPixelRatio: 1.25,
  },
};
