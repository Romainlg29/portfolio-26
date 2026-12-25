// The cockpit of a level that is only seen through a shut canopy

const COCKPIT = /^cockpit_/;
/** What the page's `cockpitStandIn.ts` paints a finish that has a texture. */
const PAINT = 0.0194;

const isCockpits = (texture) => texture !== null && COCKPIT.test(texture.getName());

/**
 * Take the cockpit's textures out.
 * @param {import("@gltf-transform/core").Document} document
 */
export const makeCockpitPlain = (document) => {
  for (const material of document.getRoot().listMaterials()) {
    if (isCockpits(material.getBaseColorTexture())) {
      material.setBaseColorTexture(null).setBaseColorFactor([PAINT, PAINT, PAINT, 1]).setMetallicFactor(0);
    }
    if (isCockpits(material.getEmissiveTexture())) {
      material.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
    }
    if (isCockpits(material.getNormalTexture())) material.setNormalTexture(null);
    if (isCockpits(material.getMetallicRoughnessTexture())) material.setMetallicRoughnessTexture(null);
    if (isCockpits(material.getOcclusionTexture())) material.setOcclusionTexture(null);
  }
};
