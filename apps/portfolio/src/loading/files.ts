import { files } from "virtual:assets";
import { ImageBitmapLoader, SRGBColorSpace, Texture } from "three";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { planesPlugin } from "./planesPlugin";
import { reportTransfer } from "./progress";
import { type LightRange, readPanorama } from "./panorama";

const models = new Map<string, Promise<GLTF>>();
const textures = new Map<string, Promise<Texture>>();
const gltfLoader = new GLTFLoader().register(planesPlugin);
/** Off the page's own thread, as the models' images are. */
const imageLoader = new ImageBitmapLoader().setOptions({
  colorSpaceConversion: "none",
  premultiplyAlpha: "none",
});

const describeFile = (path: string) => {
  const file = files.get(path);

  if (file === undefined) {
    throw new Error(`public${path} is missing: build the tool that makes it`);
  }

  return file;
};

/** Loads a model once, however many ask, and counts it in the progress. */
export const loadModel = (path: string): Promise<GLTF> => {
  const known = models.get(path);

  if (known) return known;

  const { url, bytes, sentBytes } = describeFile(path);
  const report = (share: number): void =>
    reportTransfer(url, share * sentBytes, sentBytes);

  report(0);

  const model = gltfLoader
    // Told in bytes that are unpacked already
    .loadAsync(url, ({ loaded }) => report(Math.min(loaded / bytes, 1)))
    .then((gltf) => {
      report(1);

      return gltf;
    });

  models.set(path, model);

  return model;
};

/** Counts a texture in the progress: whole when it is there, or not at all. */
const loadOnce = (
  path: string,
  load: (url: string) => Promise<Texture>,
): Promise<Texture> => {
  const known = textures.get(path);

  if (known) return known;

  const { url, sentBytes } = describeFile(path);

  reportTransfer(url, 0, sentBytes);

  const texture = load(url).then((loaded) => {
    reportTransfer(url, sentBytes, sentBytes);

    return loaded;
  });

  textures.set(path, texture);

  return texture;
};

const loadImage = async (url: string): Promise<Texture> => {
  const texture = new Texture(await imageLoader.loadAsync(url));

  texture.flipY = false;
  texture.needsUpdate = true;

  return texture;
};

/** Loads a colour texture laid out as glTF's are, once however many ask. */
export const loadTexture = (path: string): Promise<Texture> =>
  loadOnce(path, async (url) => {
    const texture = await loadImage(url);

    texture.colorSpace = SRGBColorSpace;

    return texture;
  });

/** Loads a map of numbers, not a colour, laid out as glTF's are. */
export const loadNumbers = (path: string): Promise<Texture> =>
  loadOnce(path, loadImage);

/** Loads a panorama of light, once however many ask. */
export const loadEnvironment = (
  path: string,
  range: LightRange,
): Promise<Texture> =>
  loadOnce(path, async (url) => {
    const image = await imageLoader.loadAsync(url);
    const texture = readPanorama(image, range);

    image.close();

    return texture;
  });
