// The colour and the roughness of a mesh at a point of it, for the pictures

import sharp from "sharp";

/** Sharper than this is never seen: the pictures are of a whole aircraft. */
const READ_PIXELS = 512;

const toLinear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

const LINEAR = Float32Array.from({ length: 256 }, (_unused, index) => toLinear(index / 255));

const decode = async (texture) => {
  if (!texture) return null;

  const { data, info } = await sharp(texture.getImage())
    .resize(READ_PIXELS, READ_PIXELS, { fit: "fill", kernel: "cubic" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer({ resolveWithObject: true });

  return { data, channels: info.channels };
};

/** How much of what is behind it a material lets by. */
const opacityOf = (material) => {
  const transmission = material.getExtension("KHR_materials_transmission")?.getTransmissionFactor() ?? 0;

  if (transmission > 0) return 1 - transmission;

  return material.getAlphaMode() === "BLEND" ? material.getBaseColorFactor()[3] : 1;
};

/** Every material of a document, as something to read points of. */
export const readPaints = async (document) => {
  const paints = [];

  for (const material of document.getRoot().listMaterials()) {
    paints.push({
      name: material.getName(),
      color: material.getBaseColorFactor().slice(0, 3),
      colors: await decode(material.getBaseColorTexture()),
      roughness: material.getRoughnessFactor(),
      metalness: material.getMetallicFactor(),
      packed: await decode(material.getMetallicRoughnessTexture()),
      opacity: opacityOf(material),
    });
  }

  return paints;
};

const texelAt = (u, v) => {
  const wrap = (value) => Math.min(READ_PIXELS - 1, Math.floor((value - Math.floor(value)) * READ_PIXELS));

  return wrap(v) * READ_PIXELS + wrap(u);
};

/** Colour, roughness and metalness there. */
export const paintAt = (paint, u, v) => {
  const texel = texelAt(u, v);
  const color = paint.color.map((factor, channel) =>
    paint.colors ? factor * LINEAR[paint.colors.data[texel * paint.colors.channels + channel]] : factor,
  );
  const packed = (channel) =>
    paint.packed ? paint.packed.data[texel * paint.packed.channels + channel] / 255 : 1;

  return { color, roughness: paint.roughness * packed(1), metalness: paint.metalness * packed(2) };
};
