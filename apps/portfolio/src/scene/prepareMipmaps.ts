import type { WebGPURenderer } from "three/webgpu";

/** What the scene's textures and its reflection are kept in. */
const FORMATS = [
  "rgba8unorm-srgb",
  "rgba8unorm",
  "rg8unorm",
  "rgba16float",
] as const;
const DIMENSION = "2d-array";

/** The part of three 0.186's WebGPU backend that draws mipmaps. */
type MipmapPasses = {
  mipmapShaderModule: GPUShaderModule;
  transferPipelines: Record<string, GPURenderPipeline>;
};

type Backend = {
  device?: GPUDevice;
  textureUtils?: { _getPassUtils?: () => MipmapPasses };
};

/**
 * Makes the pipelines of the mipmaps ahead, all at once: three stops for each
 * as it meets the first texture of a format. WebGL needs none.
 */
export const prepareMipmaps = async ({
  backend,
}: WebGPURenderer): Promise<void> => {
  const { device, textureUtils } = backend as unknown as Backend;
  const passes = textureUtils?._getPassUtils?.();

  if (!device || !passes) return;

  await Promise.all(
    FORMATS.map(async (format) => {
      const module = passes.mipmapShaderModule;
      const key = `${format}-${DIMENSION}`;
      const pipeline = await device.createRenderPipelineAsync({
        label: `mipmap-${key}`,
        layout: "auto",
        vertex: { module },
        fragment: {
          module,
          entryPoint: "main_2d_array",
          targets: [{ format }],
        },
      });

      passes.transferPipelines[key] ??= pipeline;
    }),
  );
};
