/** What the choice of quality rests on. */
export type DeviceProfile = {
  isTouch: boolean;
  /** Worn on the head: a phone's chip, which draws all of it twice */
  isHeadset: boolean;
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

/** Two pictures to draw, but screens that are read from an arm away. */
const HEADSET: Quality = { ...TIERS.low, consoleWidthPixels: 2048 };

const PHONE_SIDE_PIXELS = 600;

/**
 * The quality for a device: a phone or a tablet never loads the hero jet, and
 * a machine short of cores or memory gets less of everything.
 */
export const chooseQuality = (device: DeviceProfile): Quality => {
  if (device.isHeadset) return HEADSET;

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

/**
 * The lightest level that stands on its wheels, at 200 kB: the ones after it
 * are for a jet in flight, and have no landing gear.
 */
export const FIRST_LEVEL: JetLevel = 2;
/** From the desk no finer one can be told from it: 20 m off, a pixel is 5 mm. */
const LEVEL_FROM_AFAR: JetLevel = 1;

type JetView = {
  /** Beside the jet, in it, or before a camera on it */
  isClose: boolean;
  /** Whether files can be fetched before they are needed */
  hasRoom: boolean;
};

/**
 * The jet to fetch and show: the finest there may be where it is looked at.
 * From the desk the first one does, or a finer one if it costs no wait. One
 * that is there already is kept.
 */
export const chooseJetLevel = (
  { isClose, hasRoom }: JetView,
  { finestJetLevel }: Quality,
  current: JetLevel = FIRST_LEVEL,
): JetLevel => {
  const fromAfar = hasRoom ? LEVEL_FROM_AFAR : FIRST_LEVEL;
  const level = isClose ? finestJetLevel : fromAfar;

  return Math.min(level, current) as JetLevel;
};
