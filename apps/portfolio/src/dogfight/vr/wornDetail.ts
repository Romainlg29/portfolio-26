import type { Saving } from "@/headset/Savings";
import { isInVr } from "./useVr";

/** How much of the world a headset draws: less, once its frames come late. */
export type WornDetail = {
  /** How wide the picture of the clouds is, that both eyes look through */
  cloudPixels: number;
  /** Whether the land may be as fine as the device's amounts have it */
  isFineLand: boolean;
  hasBuildings: boolean;
  /**
   * Whether smoke and blasts are aeronautic's, or simple particles. Without it
   * there are no trails high up and no spray over the sea either
   */
  hasSmoke: boolean;
};

const FINEST: Readonly<WornDetail> = {
  cloudPixels: 1280,
  isFineLand: true,
  hasBuildings: true,
  hasSmoke: true,
};

export const wornDetail: WornDetail = { ...FINEST };

/** Has all be drawn again, for who puts a headset on. */
export const restoreDetail = (): void => void Object.assign(wornDetail, FINEST);

const save =
  (less: Partial<WornDetail>, before: Partial<WornDetail> = FINEST): Saving =>
  (isSaved) => {
    for (const key of Object.keys(less) as (keyof WornDetail)[]) {
      Object.assign(wornDetail, { [key]: (isSaved ? less : before)[key] });
    }
  };

export const COARSER_CLOUDS = save({ cloudPixels: 900 });
export const COARSEST_CLOUDS = save({ cloudPixels: 640 }, { cloudPixels: 900 });
export const COARSER_LAND = save({ isFineLand: false });
export const NO_BUILDINGS = save({ hasBuildings: false });
export const NO_SMOKE = save({ hasSmoke: false });

/**
 * Whether smoke and blasts are drawn as the page has them, in aeronautic's
 * puffs. A headset that is late with its frames has particles in their place.
 * @hot
 */
export const drawsSmoke = (): boolean => !isInVr() || wornDetail.hasSmoke;
