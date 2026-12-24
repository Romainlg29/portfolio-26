import { files } from "virtual:assets";
import {
  EquirectangularReflectionMapping,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
} from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EXRLoader } from "three/addons/loaders/EXRLoader.js";
import { reportTransfer } from "./progress";

const models = new Map<string, Promise<GLTF>>();
const textures = new Map<string, Promise<Texture>>();
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const textureLoader = new TextureLoader();
const exrLoader = new EXRLoader();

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

/** Loads a colour texture laid out as glTF's are, once however many ask. */
export const loadTexture = (path: string): Promise<Texture> =>
  loadOnce(path, async (url) => {
    const texture = await textureLoader.loadAsync(url);

    texture.colorSpace = SRGBColorSpace;
    texture.flipY = false;

    return texture;
  });

/** Loads a map of numbers, not a colour, that repeats both ways. */
export const loadTiled = (path: string): Promise<Texture> =>
  loadOnce(path, async (url) => {
    const texture = await textureLoader.loadAsync(url);

    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.anisotropy = 4;

    return texture;
  });

/** Loads a panorama of light, once however many ask. */
export const loadEnvironment = (path: string): Promise<Texture> =>
  loadOnce(path, async (url) => {
    const texture = await exrLoader.loadAsync(url);

    texture.mapping = EquirectangularReflectionMapping;

    return texture;
  });
