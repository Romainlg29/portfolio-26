import type { Vector3Like } from "three";
import type { GroundHeights } from "./heights";
import { handedOver, lightGround } from "./shade";

export type Unlit = { heights: GroundHeights; sun: Vector3Like };

const answer = ({ heights, sun }: Unlit): void => {
  const light = lightGround(heights, sun);

  postMessage(light, handedOver(light));
};

addEventListener("message", ({ data }: MessageEvent<Unlit>) => answer(data));
