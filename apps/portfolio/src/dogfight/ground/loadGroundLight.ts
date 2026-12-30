import { once } from "@/scene/once";
import type { Rules } from "../flight/Rules";
import { SUN_DIRECTION } from "../scene/air";
import type { GroundLight } from "./shade";
import type { Unlit } from "./shade.worker";

const askWorker = (unlit: Unlit): Promise<GroundLight> => {
  const worker = new Worker(new URL("./shade.worker.ts", import.meta.url), {
    type: "module",
  });
  const { near, far } = unlit.heights;

  return new Promise<GroundLight>((resolve, reject) => {
    worker.addEventListener("message", ({ data }: MessageEvent<GroundLight>) =>
      resolve(data),
    );
    worker.addEventListener("error", () =>
      reject(new Error("The light of the ground was not worked out")),
    );
    worker.postMessage(unlit, [near.heights.buffer, far.heights.buffer]);
  }).finally(() => worker.terminate());
};

const light = async (rules: Rules, stride: number): Promise<GroundLight> => {
  const { x, y, z } = SUN_DIRECTION;
  const read = (): Unlit => ({
    heights: rules.readGround(stride),
    sun: { x, y, z },
  });

  try {
    return await askWorker(read());
  } catch {
    // Late is better than no ground to fly over
    const { lightGround } = await import("./shade");
    const { heights, sun } = read();

    return lightGround(heights, sun);
  }
};

type Load = () => Promise<GroundLight>;

const lights = new WeakMap<Rules, Map<number, Load>>();

/** How the ground is lit, worked out beside the page: it takes longer than a frame has. */
export const loadGroundLight = (
  rules: Rules,
  stride: number,
): Promise<GroundLight> => {
  const byStride = lights.get(rules) ?? new Map<number, Load>();
  const load = byStride.get(stride) ?? once(() => light(rules, stride));

  lights.set(rules, byStride);
  byStride.set(stride, load);

  return load();
};
