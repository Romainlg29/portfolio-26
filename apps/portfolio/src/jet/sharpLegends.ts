import { MeshStandardMaterial, type Object3D, type Texture } from "three";
import { loadTexture } from "@/loading";
import type { JetLevel } from "@/quality";
import { isHeadset } from "@/quality/isHeadset";
import { meshesOf } from "@/scene/meshesOf";

/** The material of the panels, which has all that is written on them. */
const LEGENDS = "Panel_Black";
const ANISOTROPY = 8;
/** The finest level has them in its own file, as sharp as they were painted. */
const FINEST: JetLevel = 0;

const panelsOf = (model: Object3D): MeshStandardMaterial[] => {
  const materials = meshesOf(model)
    .map(({ material }) => material)
    .filter((material) => material instanceof MeshStandardMaterial)
    .filter(({ name }) => name === LEGENDS);

  return [...new Set(materials)];
};

const print = (map: Texture | null, { image }: Texture): void => {
  if (!map) return;

  map.dispose();
  map.image = image;
  map.needsUpdate = true;
};

/** Coarse ones can be read too, so none that is missing stops the jet. */
const loadLegends = async (): Promise<readonly Texture[]> => {
  try {
    return await Promise.all([
      loadTexture("/textures/jet/legends_color.avif"),
      loadTexture("/textures/jet/legends_glow.avif"),
    ]);
  } catch {
    return [];
  }
};

/**
 * What is written by the switches is read aslant, from the seat. A headset
 * draws a coarser jet but brings the eyes as near: it has the writing apart.
 */
export const sharpenLegends = async (
  model: Object3D,
  level: JetLevel,
): Promise<void> => {
  const panels = panelsOf(model);

  for (const { map, emissiveMap } of panels) {
    if (map) map.anisotropy = ANISOTROPY;
    if (emissiveMap) emissiveMap.anisotropy = ANISOTROPY;
  }
  if (panels.length === 0 || level === FINEST || !isHeadset()) return;

  const [color, glow] = await loadLegends();

  if (!color || !glow) return;

  for (const { map, emissiveMap } of panels) {
    print(map, color);
    print(emissiveMap, glow);
  }
};
