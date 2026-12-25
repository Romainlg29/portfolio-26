import {
  createRoot,
  extend,
  events as pointerEvents,
  type RootState,
} from "@react-three/fiber";
import { type FC, type ReactNode, useEffect, useRef } from "react";
import { Group, PCFShadowMap } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { HangarBoundary } from "./HangarBoundary";
import { leaveBrokenHangar } from "./view";

// What aeronautic's components name in their JSX, besides primitives
extend({ Group });

/** Nothing casts one. R3F's own choice of a kind is one that three has dropped. */
const NO_SHADOWS = { enabled: false, type: PCFShadowMap };
const CAMERA = { near: 0.05, far: 120, fov: 32 };

type HangarCanvasProps = {
  createRenderer: (props: object) => Promise<WebGPURenderer>;
  pixelRatio: number;
  onCreated: (state: RootState) => void;
  /** The scene. It is made once, then follows the stores by itself */
  children: ReactNode;
};

/** Makes the scene in a canvas. Returns how to take it away. */
const startScene = (
  canvas: HTMLCanvasElement,
  { createRenderer, pixelRatio, onCreated, children }: HangarCanvasProps,
): (() => void) => {
  const root = createRoot(canvas);
  const place = canvas.parentElement!;
  const store = root
    .configure({
      gl: createRenderer as never,
      flat: true,
      shadows: NO_SHADOWS,
      // Until the first picture can be drawn at once: `FirstPicture` starts it
      frameloop: "never",
      dpr: pixelRatio,
      camera: CAMERA,
      events: pointerEvents,
      size: place.getBoundingClientRect(),
      onCreated,
    })
    .then(() => root.render(<HangarBoundary>{children}</HangarBoundary>));
  const fit = async (): Promise<void> => {
    const { width, height, top, left } = place.getBoundingClientRect();

    // Nothing is shown of it behind the text
    if (width > 0) {
      (await store).getState().setSize(width, height, top, left);
    }
  };
  const observer = new ResizeObserver(() => void fit());

  observer.observe(place);
  store.catch(leaveBrokenHangar);

  return () => {
    observer.disconnect();
    root.unmount();
  };
};

/**
 * React Three Fiber's canvas without its own component, which knows all of
 * three by name for JSX and so ships all of it. The scene is made of
 * `<primitive>`: any other element has to be in `extend` above.
 */
export const HangarCanvas: FC<HangarCanvasProps> = (props) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  const first = useRef(props);

  useEffect(() => startScene(canvas.current!, first.current), []);

  return <canvas ref={canvas} aria-hidden />;
};
