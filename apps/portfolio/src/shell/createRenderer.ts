import {
  type Backend,
  Renderer,
  StandardNodeLibrary,
  WebGPUBackend,
  type WebGPURenderer,
} from "three/webgpu";
import { isHeadset } from "@/quality/isHeadset";
import { avoidTransients } from "@/scene/avoidTransients";
import { keepPipelines } from "@/scene/keepPipelines";
import { keepSamplesInChip } from "@/scene/keepSamplesInChip";
import { prepareRenderer } from "@/scene/prepareRenderer";
import { isWebGLAsked, leaveRenderer } from "./fallback";

const POWER_PREFERENCE = "high-performance";

type BackendMaker = (parameters: object) => Backend;

/**
 * Whether WebGPU has a graphics card here, asked as three will ask. A headset is
 * not asked: its browser has only just begun to show WebGPU in VR.
 */
const hasWebGPU = async (): Promise<boolean> => {
  if (!("gpu" in navigator) || isWebGLAsked() || isHeadset()) return false;

  try {
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: POWER_PREFERENCE,
      featureLevel: "compatibility",
    } as GPURequestAdapterOptions);

    return adapter !== null;
  } catch {
    return false;
  }
};

const loadWebGL = async (): Promise<BackendMaker> => {
  const { default: WebGLBackend } =
    await import("three/src/renderers/webgl-fallback/WebGLBackend.js");

  return (parameters) => new WebGLBackend(parameters);
};

const start = async (
  make: BackendMaker,
  parameters: object,
): Promise<WebGPURenderer> => {
  const renderer = new Renderer(make(parameters), parameters);

  renderer.library = new StandardNodeLibrary();
  await renderer.init();

  // The class is the same but for its choice of a backend, which is made here,
  // and for the mark that aeronautic knows it by
  return Object.assign(renderer, { isWebGPURenderer: true } as const);
};

/** Whether a renderer is the fallback. */
export const isWebGL = ({ backend }: WebGPURenderer): boolean =>
  "isWebGLBackend" in backend;

/** Leaves a renderer whose graphics card went away: it draws nothing more. */
const watchLoss = (renderer: WebGPURenderer): void => {
  const lose = renderer.onDeviceLost;

  renderer.onDeviceLost = (info) => {
    lose.call(renderer, info);
    leaveRenderer(`Lost: ${info.message}`, isWebGL(renderer));
  };
};

/**
 * The renderer's factory, for R3F: WebGPU, or three's WebGL 2 fallback where
 * there is none. `?renderer=webgl` asks for the fallback, to check it. Three's
 * own `WebGPURenderer` ships both to everyone: here each device fetches one.
 */
export const createRenderer =
  (antialias: boolean): ((props: object) => Promise<WebGPURenderer>) =>
  async (props) => {
    avoidTransients();

    const parameters = {
      ...props,
      antialias,
      powerPreference: POWER_PREFERENCE,
    };
    const make = (await hasWebGPU())
      ? (given: object) => new WebGPUBackend(given)
      : await loadWebGL();
    const renderer = await start(make, parameters).catch(async () =>
      // A card that is there and still gives no device
      start(await loadWebGL(), parameters),
    );

    watchLoss(renderer);
    keepPipelines(renderer);
    keepSamplesInChip(renderer);
    // Whoever waits for it is told if it fails
    prepareRenderer(renderer).catch(() => {});

    return renderer;
  };
