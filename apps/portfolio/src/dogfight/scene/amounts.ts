import type { TireQualityName } from "@aeronautic/tires";
import type { QualityTier } from "@/quality";
import { isHeadset } from "@/quality/isHeadset";
import type { SeaDetail } from "./Sea";
import { EXTRAS } from "./useExtras";

/** Device pixels a CSS pixel, at most and on any device. */
export const FINEST_PIXEL_RATIO = 2;

/** What a device has the strength for. */
export type Amounts = {
  particles: number;
  sea: SeaDetail;
  /** How many pixels of the picture one of the ground's may be spread on */
  groundPixels: number;
  /** How far off the last of the buildings are drawn */
  buildingMeters: number;
  /** How far apart the lamps along a runway's edges are */
  runwayLampMeters: number;
  /** Every how many of the island's heights, 100 m apart, one is lit by */
  shadeStride: number;
  smokeEveryMeters: number;
  /**
   * How many of `EXTRAS` it begins with. The others come if its frames keep up, on
   * a phone as on a computer, and all of them go where they do not
   */
  firstExtras: number;
  /** How many of `EXTRAS` it can ever have */
  mostExtras: number;
  /** `Contrails`, high up */
  contrails: "low" | "medium";
  /**
   * The smoke of missiles: how many trails at most, of how many puffs each, and
   * how long it stays. With too few puffs for as long as a motor burns, a trail is
   * a string of beads
   */
  missileSmoke: { missiles: number; puffs: number; seconds: number };
  /**
   * One jet's flares in the air at once, and the puffs of smoke behind each: as
   * many on every device, for them to look the same. With too few, they are a
   * string of beads, or a cord as smooth as a ribbon
   */
  flares: { flares: number; puffs: number };
  /** Of one jet's gun, and of all that rounds strike */
  gun: "low" | "medium" | "high";
  /**
   * What burns on one jet: places at once, those just put out with them, the
   * puffs of smoke behind each, and its tongues of flame
   */
  damage: { points: number; puffs: number; flames: number };
  /** The smoke of tyres that touch down, and the water that they throw */
  tyres: TireQualityName;
  /** Of a low pass over the sea */
  skimming: { wakePieces: number; sprayEveryMeters: number };
  /**
   * Device pixels a CSS pixel at first: the sea and the clouds fill all of them.
   * `PictureScale` goes on from there, up to `FINEST_PIXEL_RATIO`
   */
  firstPixelRatio: number;
};

export const amounts: Readonly<Record<QualityTier, Amounts>> = {
  high: {
    particles: 4096,
    sea: { waveGrid: 256, framesPerStep: 1 },
    groundPixels: 4,
    buildingMeters: 8000,
    runwayLampMeters: 60,
    shadeStride: 1,
    smokeEveryMeters: 8,
    firstExtras: 3,
    mostExtras: EXTRAS.length,
    contrails: "medium",
    missileSmoke: { missiles: 12, puffs: 4096, seconds: 30 },
    flares: { flares: 96, puffs: 512 },
    gun: "high",
    damage: { points: 6, puffs: 160, flames: 12 },
    tyres: "high",
    skimming: { wakePieces: 384, sprayEveryMeters: 3 },
    firstPixelRatio: 2,
  },
  medium: {
    particles: 2560,
    sea: { waveGrid: 128, framesPerStep: 1 },
    groundPixels: 6,
    buildingMeters: 5000,
    runwayLampMeters: 60,
    shadeStride: 2,
    smokeEveryMeters: 11,
    firstExtras: 2,
    mostExtras: EXTRAS.length,
    contrails: "low",
    missileSmoke: { missiles: 8, puffs: 3072, seconds: 20 },
    flares: { flares: 48, puffs: 512 },
    gun: "medium",
    damage: { points: 4, puffs: 100, flames: 9 },
    tyres: "medium",
    skimming: { wakePieces: 256, sprayEveryMeters: 6 },
    firstPixelRatio: 1.5,
  },
  low: {
    particles: 1536,
    sea: { waveGrid: 128, framesPerStep: 2 },
    groundPixels: 10,
    buildingMeters: 3000,
    runwayLampMeters: 120,
    shadeStride: 2,
    smokeEveryMeters: 15,
    firstExtras: 0,
    mostExtras: EXTRAS.length,
    contrails: "low",
    missileSmoke: { missiles: 5, puffs: 3072, seconds: 20 },
    flares: { flares: 24, puffs: 512 },
    gun: "low",
    damage: { points: 4, puffs: 60, flames: 6 },
    tyres: "low",
    skimming: { wakePieces: 160, sprayEveryMeters: 6 },
    firstPixelRatio: 1.25,
  },
};

/**
 * What a headset has the strength for. Its land is as fine as a computer's: a
 * picture for each eye is as large as a screen, and hills are what a pilot
 * goes by. `wornDetail` takes of it once frames come late.
 */
const HEADSET: Amounts = {
  ...amounts.low,
  particles: 2560,
  groundPixels: 5,
  buildingMeters: 5000,
  shadeStride: 1,
  smokeEveryMeters: 11,
  // No vapour over the wings, only the trails of their tips (`TipTrails`), and no
  // canopy glass: that reads how far off the picture is, which in VR there is no telling
  firstExtras: 2,
  mostExtras: 2,
  missileSmoke: { missiles: 4, puffs: 2048, seconds: 8 },
  skimming: amounts.medium.skimming,
};

/** What this device has the strength for. */
export const amountsOf = (tier: QualityTier): Amounts =>
  isHeadset() ? HEADSET : amounts[tier];
