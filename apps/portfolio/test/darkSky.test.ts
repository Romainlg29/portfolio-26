import type { CubeTexture } from "three";
import { describe, expect, it } from "vitest";
import { createDarkSky } from "@/hangar/Lighting";

describe("the dark sky", () => {
  it("has a cube's six faces, or WebGPU draws nothing of the hangar", () => {
    const { images } = createDarkSky() as CubeTexture;

    expect(images).toHaveLength(6);
    expect(images[0]).toMatchObject({ width: 1, height: 1 });
  });
});
