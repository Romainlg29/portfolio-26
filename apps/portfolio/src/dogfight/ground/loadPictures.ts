import type { Texture } from "three";
import { loadTexture } from "@/loading";
import type { QualityTier } from "@/quality";
import type { GroundPictures } from "./Ground";

/** Pixels a side of the pictures that `tools/ground` made. */
const SIZES: Readonly<Record<QualityTier, { near: number; far: number }>> = {
  high: { near: 2048, far: 1024 },
  medium: { near: 2048, far: 512 },
  low: { near: 1024, far: 512 },
};
const ANISOTROPY = 8;

const load = async (name: string): Promise<Texture> => {
  const texture = await loadTexture(`/textures/ground/${name}.avif`);

  texture.anisotropy = ANISOTROPY;

  return texture;
};

const loading = new Map<QualityTier, Promise<GroundPictures>>();

/** Fetches what the ground looks like, once for a quality. */
export const loadPictures = (tier: QualityTier): Promise<GroundPictures> => {
  const known = loading.get(tier);

  if (known) return known;

  const { near, far } = SIZES[tier];
  const pictures = Promise.all([load(`near_${near}`), load(`far_${far}`)]).then(
    ([nearPicture, farPicture]) => ({ near: nearPicture, far: farPicture }),
  );

  loading.set(tier, pictures);

  return pictures;
};
