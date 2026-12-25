import { files } from "virtual:assets";
import { SRGBColorSpace, Texture } from "three";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { planesPlugin } from "./planesPlugin";
import { reportTransfer } from "./progress";
import { type LightRange, readPanorama } from "./panorama";
import { readImage } from "./readImage";

const models = new Map<string, Promise<GLTF>>();
const textures = new Map<string, Promise<Texture>>();
const gltfLoader = new GLTFLoader().register(planesPlugin);

const describeFile = (path: string) => {
  const file = files.get(path);

  if (file === undefined) {
    throw new Error(`public${path} is missing: build the tool that makes it`);
  }

  return file;
};

/** Where a file of `public/` is fetched from, for who loads it on their own. */
export const addressOf = (path: string): string => describeFile(path).url;

/**
 * Parses a model anew, for who changes its parts otherwise than everyone else.
 * Its file is the browser's by then, and is not counted.
 */
export const loadOwnModel = (path: string): Promise<GLTF> =>
  gltfLoader.loadAsync(describeFile(path).url);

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
  const texture = new Texture(await readImage(url));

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
    const image = await readImage(url);
    const texture = readPanorama(image, range);

    image.close();

    return texture;
  });
