import {
  createRoot,
  extend,
  events as pointerEvents,
  type RootState,
} from "@react-three/fiber";
import { type FC, type ReactNode, useEffect, useRef } from "react";
import { Group } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { clickAsPressed } from "@/access/headsetClicks";
import { isHeadset } from "@/quality/isHeadset";
import { HangarBoundary } from "./HangarBoundary";
import { leaveBrokenHangar } from "./view";

// What aeronautic's components name in their JSX, besides primitives
extend({ Group });

const CAMERA = { near: 0.05, far: 120, fov: 32 };

type HangarCanvasProps = {
  createRenderer: (props: object) => Promise<WebGPURenderer>;
  pixelRatio: number;
  onCreated: (state: RootState) => void;
  /** The scene. It is made once, then follows the stores by itself */
  children: ReactNode;
};

/** A frame that fails is kept in the state, where nobody would hear of it. */
const tellError = ({ error }: RootState, before: RootState): void => {
  if (error && error !== before.error) reportError(error);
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
      renderer: createRenderer,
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
  const stopClicks = isHeadset() ? clickAsPressed(canvas, place) : null;
  const observer = new ResizeObserver(() => void fit());

  observer.observe(place);
  store.then((state) => state.subscribe(tellError)).catch(leaveBrokenHangar);

  return () => {
    stopClicks?.();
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
