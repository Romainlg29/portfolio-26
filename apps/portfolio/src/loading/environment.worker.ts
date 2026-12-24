/* oxlint-disable aeronautic/no-allocation-in-hot-code -- it is told of one panorama in a visit, or two */
import type { PixelFormat, TextureDataType } from "three";
import { EXRLoader } from "three/addons/loaders/EXRLoader.js";

/** What a texture is made of, once its file is read. */
export type Panorama = {
  data: Uint16Array<ArrayBuffer>;
  width: number;
  height: number;
  format: PixelFormat;
  type: TextureDataType;
};

type Asked = { url: string; file: ArrayBuffer };

const scope = globalThis as unknown as {
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent<Asked>) => void,
  ) => void;
  postMessage: (
    message: { url: string; panorama?: Panorama; error?: string },
    transfer?: Transferable[],
  ) => void;
};

const loader = new EXRLoader();

/** Reads a panorama away from the page, whose first picture waits on it. */
scope.addEventListener("message", ({ data: { url, file } }) => {
  try {
    const { data, width, height, format, type } = loader.parse(
      file,
    ) as Panorama;
    const panorama = { data, width, height, format, type };

    scope.postMessage({ url, panorama }, [data.buffer]);
  } catch (error) {
    scope.postMessage({ url, error: String(error) });
  }
});
