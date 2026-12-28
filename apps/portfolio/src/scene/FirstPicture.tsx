import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import type { WebGPURenderer } from "three/webgpu";
import { useFloorReflection } from "@/hangar";
import { prepareRenderer } from "./prepareRenderer";
import { compilePasses, recordPasses } from "./rehearse";

/**
 * Told of the first picture in the frame that drew it.
 * @param isLast Whether there will be no other to judge instead
 * @returns Whether it is good, or else it is drawn and told of again
 */
export type OnReady = (renderer: WebGPURenderer, isLast: boolean) => boolean;

/** A browser may show its first frames late: about a second of them. */
const MOST_PICTURES = 60;

/**
 * Holds the first picture until every pipeline in it is made, all at the same
 * time and off the main thread. Nothing is drawn before: a frame that lacks
 * one waits for it, and all the page with it. The canvas starts with its loop
 * stopped, and this starts it.
 */
export const FirstPicture: FC<{ onReady: OnReady }> = ({ onReady }) => {
  const get = useThree((state) => state.get);
  const reflection = useFloorReflection();

  useEffect(() => {
    let isWanted = true;
    const renderer = get().renderer as WebGPURenderer;

    const compile = async (): Promise<void> => {
      await prepareRenderer(renderer);

      // A frame of no time at all: it places the camera and paints the screens
      const passes = recordPasses(renderer, () => get().advance(0));

      await compilePasses(renderer, passes, { hasOutput: true });
    };

    const show = (): void => {
      if (!isWanted) return;

      reflection.touch();
      get().setFrameloop("demand");
      judge(1);
    };

    const judge = (count: number): void => {
      get().invalidate();
      requestAnimationFrame(() => {
        if (!isWanted) return;
        if (!onReady(renderer, count >= MOST_PICTURES)) judge(count + 1);
      });
    };

    void compile()
      // Drawn all the same: the frame makes what is missing, and is long
      .catch((error: unknown) => console.warn("Shaders made late.", error))
      .then(show);

    return () => {
      isWanted = false;
    };
  }, [get, reflection, onReady]);

  return null;
};
