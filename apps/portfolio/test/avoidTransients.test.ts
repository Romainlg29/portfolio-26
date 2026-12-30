import { afterEach, describe, expect, it, vi } from "vitest";
import { avoidTransients } from "../src/scene/avoidTransients";

/** As a browser has it: none of its names can be changed or taken away. */
const stubUsages = (): void => {
  const usages = Object.freeze({
    RENDER_ATTACHMENT: 0x10,
    TRANSIENT_ATTACHMENT: 0x20,
  });

  vi.stubGlobal("GPUTextureUsage", usages);
};

afterEach(() => void vi.unstubAllGlobals());

describe("pictures that never leave the graphics chip", () => {
  it("are not known in Safari, whose graphics process they break", () => {
    stubUsages();
    vi.stubGlobal("navigator", { vendor: "Apple Computer, Inc." });
    avoidTransients();
    avoidTransients();

    expect(GPUTextureUsage).toEqual({ RENDER_ATTACHMENT: 0x10 });
  });

  it("are left to Chrome", () => {
    stubUsages();
    vi.stubGlobal("navigator", { vendor: "Google Inc." });
    avoidTransients();

    expect(GPUTextureUsage).toHaveProperty("TRANSIENT_ATTACHMENT", 0x20);
  });

  it("are no matter where there is no WebGPU", () => {
    vi.stubGlobal("navigator", { vendor: "Apple Computer, Inc." });

    expect(avoidTransients).not.toThrow();
  });
});
