import {
  ArrayCamera,
  type Camera,
  type PerspectiveCamera,
  type RenderTarget,
} from "three";
import type { MRTNode, WebGPURenderer } from "three/webgpu";

/** What every Quest keeps up: 90 leaves too little time for two pictures. */
const FRAMES_A_SECOND = 72;
/**
 * Of the width and height a headset proposes. Less is quicker, but then the
 * cockpit's small texts are not read.
 */
export const PICTURE_SHARE = 1;

/** One camera for each eye, as a headset has: shaders are made for that many. */
export const createEyes = (camera: PerspectiveCamera): ArrayCamera => {
  const eyes = new ArrayCamera([camera.clone(), camera.clone()]);

  eyes.layers.mask = camera.layers.mask;

  return eyes;
};

/** What three 0.187 keeps of each kind of target it draws into. */
type RenderContexts = {
  get: (
    target?: RenderTarget | null,
    outputs?: MRTNode | null,
    depth?: number,
    camera?: Camera | null,
  ) => unknown;
};

/** Deeper than any drawing that starts another goes. */
const EYES_DEPTH = 100;

const keptApart = new WeakSet<RenderContexts>();

/**
 * Has three keep what it made for two eyes beside what it made for one. It
 * knows a target by its format alone, so the floor's reflection and the eyes
 * each threw out the other's shaders and buffers, in every frame that drew both.
 * @param camera The page's, in whose place three puts the eyes during a session
 */
export const keepEyesApart = (
  renderer: WebGPURenderer,
  camera: Camera,
): void => {
  const contexts = (renderer as unknown as { _renderContexts: RenderContexts })
    ._renderContexts;

  if (keptApart.has(contexts)) return;

  const get = contexts.get.bind(contexts);

  keptApart.add(contexts);
  contexts.get = (target, outputs, depth = 0, from = null) => {
    const { enabled, isPresenting } = renderer.xr;
    const isForEyes =
      from !== null &&
      ("isArrayCamera" in from || (from === camera && enabled && isPresenting));

    return get(target, outputs, isForEyes ? EYES_DEPTH + depth : depth, from);
  };
};

/** Asks for the pace that is wanted, if this headset lets itself be asked. */
export const setPace = async (session: XRSession): Promise<void> => {
  if (session.supportedFrameRates?.includes(FRAMES_A_SECOND) !== true) return;

  try {
    await session.updateTargetFrameRate(FRAMES_A_SECOND);
  } catch {
    // It then keeps its own
  }
};
