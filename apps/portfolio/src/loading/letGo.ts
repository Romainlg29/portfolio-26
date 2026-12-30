import {
  type Material,
  Mesh,
  type Object3D,
  type TextureSource,
  Texture,
} from "three";

/** Who is still to be sent to the graphics card, of those that share a picture. */
const waiting = new WeakMap<TextureSource<unknown>, Set<Texture>>();

const letGo = (source: TextureSource<unknown>, picture: ImageBitmap): void => {
  const { width, height } = picture;

  picture.close();
  // Three still asks how large it is
  source.data = { width, height };
};

/**
 * Has pictures be let go of once the graphics card has them: unpacked, they take as much
 * again of the memory. What shares one is to be told of together, as one that comes later
 * would find nothing. Whoever gives a texture another picture keeps that one.
 */
export const letGoOnceSent = (textures: Iterable<Texture>): void => {
  for (const texture of textures) {
    const { source } = texture;
    const picture: unknown = source.data;

    if (!(picture instanceof ImageBitmap)) continue;

    const sharing = waiting.get(source) ?? new Set();

    waiting.set(source, sharing.add(texture));
    texture.onUpdate = () => {
      texture.onUpdate = null;
      sharing.delete(texture);
      if (sharing.size === 0 && source.data === picture) letGo(source, picture);
    };
  }
};

const isTexture = (value: unknown): value is Texture =>
  value instanceof Texture;

/** Every texture that a model is painted with. */
export const texturesOf = (model: Object3D): Set<Texture> => {
  const textures = new Set<Texture>();

  model.traverse((object) => {
    if (!(object instanceof Mesh)) return;

    const materials = [object.material as Material | Material[]].flat();

    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (isTexture(value)) textures.add(value);
      }
    }
  });

  return textures;
};
