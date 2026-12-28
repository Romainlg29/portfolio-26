import type { Saving } from "@/headset/Savings";

/** How much of the world a headset draws: less, once its frames come late. */
export type WornDetail = {
  /** How wide the picture of the clouds is, that both eyes look through */
  cloudPixels: number;
  /** Whether the clouds are those of the page, or simple puffs */
  hasVolume: boolean;
  /** Whether the land may be as fine as the device's amounts have it */
  isFineLand: boolean;
  hasBuildings: boolean;
};

const FINEST: Readonly<WornDetail> = {
  cloudPixels: 1280,
  hasVolume: true,
  isFineLand: true,
  hasBuildings: true,
};

export const wornDetail: WornDetail = { ...FINEST };

/** Has all be drawn again, for who puts a headset on. */
export const restoreDetail = (): void => void Object.assign(wornDetail, FINEST);

const save =
  (less: Partial<WornDetail>): Saving =>
  () =>
    void Object.assign(wornDetail, less);

export const COARSER_CLOUDS = save({ cloudPixels: 900 });
export const COARSEST_CLOUDS = save({ cloudPixels: 640 });
export const COARSER_LAND = save({ isFineLand: false });
export const NO_BUILDINGS = save({ hasBuildings: false });
export const PUFFS = save({ hasVolume: false });
