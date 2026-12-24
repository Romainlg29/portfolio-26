/** What the choice of quality rests on. */
export type DeviceProfile = {
  isTouch: boolean;
  /** The shorter side of the screen, in CSS pixels */
  shortSidePixels: number;
  /** Device pixels a CSS pixel */
  pixelRatio: number;
  processorCores: number;
  /** Undefined where the browser does not say */
  memoryGigabytes: number | undefined;
};

export type QualityTier = "low" | "medium" | "high";

export type JetLevel = 0 | 1 | 2 | 3 | 4;

export type Quality = {
  tier: QualityTier;
  /** Device pixels drawn a CSS pixel, at most */
  maximumPixelRatio: number;
  antialias: boolean;
  /** The finest jet to load, 0 being the finest there is */
  finestJetLevel: JetLevel;
  /** The jet drawn in the floor's reflection */
  reflectedJetLevel: JetLevel;
  /** The reflection's size, as a share of the canvas */
  reflectionScale: number;
  /** Whether fine ripples break the reflection: one more read a pixel */
  hasFineRipples: boolean;
  /** A console's width, in pixels */
  consoleWidthPixels: number;
};

const TIERS: Readonly<Record<QualityTier, Quality>> = {
  high: {
    tier: "high",
    maximumPixelRatio: 2,
    antialias: true,
    finestJetLevel: 0,
    reflectedJetLevel: 2,
    reflectionScale: 0.5,
    hasFineRipples: true,
    consoleWidthPixels: 2048,
  },
  medium: {
    tier: "medium",
    maximumPixelRatio: 2,
    antialias: true,
    finestJetLevel: 1,
    reflectedJetLevel: 2,
    reflectionScale: 0.5,
    hasFineRipples: false,
    consoleWidthPixels: 1536,
  },
  low: {
    tier: "low",
    maximumPixelRatio: 1.5,
    // As the reflection has it: without it every shader would be made twice
    antialias: true,
    finestJetLevel: 1,
    reflectedJetLevel: 2,
    reflectionScale: 0.35,
    hasFineRipples: false,
    consoleWidthPixels: 1280,
  },
};

const PHONE_SIDE_PIXELS = 600;

/**
 * The quality for a device: a phone or a tablet never loads the hero jet, and
 * a machine short of cores or memory gets less of everything.
 */
export const chooseQuality = (device: DeviceProfile): Quality => {
  const isSmall =
    device.processorCores <= 4 || (device.memoryGigabytes ?? 8) <= 4;
  const isHandheld =
    device.isTouch || device.shortSidePixels < PHONE_SIDE_PIXELS;

  if (isHandheld) return isSmall ? TIERS.low : TIERS.medium;

  return isSmall ? TIERS.medium : TIERS.high;
};

/** A quality by its name, for `?quality=low`, or null when there is none. */
export const qualityByName = (name: string | null): Quality | null =>
  name !== null && Object.hasOwn(TIERS, name)
    ? TIERS[name as QualityTier]
    : null;

/** Past this many metres each level gives way to the next: SPEC.md's budgets. */
const LEVEL_ENDS_METERS = [40, 120, 500, 2000] as const;

/** A level is kept this much past its end, so it does not flicker there. */
const HYSTERESIS = 1.1;

/**
 * The jet's level of detail at a distance, never finer than the device allows.
 */
export const chooseJetLevel = (
  distanceMeters: number,
  finest: JetLevel,
  current: JetLevel = 4,
): JetLevel => {
  const far = LEVEL_ENDS_METERS.findIndex(
    (end, level) =>
      distanceMeters <= (level === current ? end * HYSTERESIS : end),
  );
  const level = (far === -1 ? LEVEL_ENDS_METERS.length : far) as JetLevel;

  return level < finest ? finest : level;
};
