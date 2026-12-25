import { files } from "virtual:assets";
import {
  DataTexture,
  EquirectangularReflectionMapping,
  ImageBitmapLoader,
  LinearFilter,
  LinearSRGBColorSpace,
  SRGBColorSpace,
  Texture,
} from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { reportTransfer } from "./progress";
import { readPanorama } from "./readPanorama";

const DECODERS = 2;

const models = new Map<string, Promise<GLTF>>();
const textures = new Map<string, Promise<Texture>>();
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Off the page's own thread, as the models' images are. */
const imageLoader = new ImageBitmapLoader().setOptions({
  colorSpaceConversion: "none",
  premultiplyAlpha: "none",
});

// The models' points are decoded in workers too
// oxlint-disable-next-line react-hooks/rules-of-hooks -- it is no hook of React's
MeshoptDecoder.useWorkers?.(DECODERS);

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

  const { url, bytes } = describeFile(path);

  reportTransfer(url, 0, bytes);

  const model = gltfLoader
    .loadAsync(url, ({ loaded }) => reportTransfer(url, loaded, bytes))
    .then((gltf) => {
      reportTransfer(url, bytes, bytes);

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

  const { url, bytes } = describeFile(path);

  reportTransfer(url, 0, bytes);

  const texture = load(url).then((loaded) => {
    reportTransfer(url, bytes, bytes);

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
export const loadEnvironment = (path: string): Promise<Texture> =>
  loadOnce(path, async (url) => {
    const { data, width, height, format, type } = await readPanorama(url);
    const texture = new DataTexture(data, width, height, format, type);

    texture.mapping = EquirectangularReflectionMapping;
    texture.colorSpace = LinearSRGBColorSpace;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;

    return texture;
  });
