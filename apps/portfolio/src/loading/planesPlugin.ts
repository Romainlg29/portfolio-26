import type {
  GLTFLoaderPlugin,
  GLTFParser,
} from "three/addons/loaders/GLTFLoader.js";
import { type Planes, PLANES, readPlanes } from "./planes";

/** Where a stream is in the file, and what it is. */
type PlanesView = Planes & {
  buffer: number;
  byteOffset: number;
  byteLength: number;
};

type ViewDefinition = {
  extensions?: Partial<Record<typeof PLANES, PlanesView>>;
};

/** Reads the streams that `readPlanes` knows, for three's glTF loader. */
export const planesPlugin = (parser: GLTFParser): GLTFLoaderPlugin => ({
  name: PLANES,
  loadBufferView: (index) => {
    const { bufferViews } = parser.json as { bufferViews: ViewDefinition[] };
    const view = bufferViews[index]?.extensions?.[PLANES];

    if (view === undefined) return null;

    return parser
      .getDependency("buffer", view.buffer)
      .then((buffer: ArrayBuffer) =>
        readPlanes(
          new Uint8Array(buffer, view.byteOffset, view.byteLength),
          view,
        ),
      );
  },
});
