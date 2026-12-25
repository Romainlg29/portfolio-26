import type { Texture } from "three";
import type { WebGPURenderer } from "three/webgpu";

type DepthContext = { renderTarget: { samples: number } & Size };
type Size = { width: number; height: number };

type StorageMaker = (
  buffer: WebGLRenderbuffer,
  context: DepthContext,
  samples: number,
  isMultisampled?: boolean,
) => void;

/** What WebGL calls a renderbuffer that is smoothed inside of the chip. */
type Multisampling = {
  renderbufferStorageMultisampleEXT: WebGL2RenderingContext["renderbufferStorageMultisample"];
};

/** The parts of three 0.187's WebGL backend that keep a picture's depth. */
type Backend = {
  isWebGLBackend?: boolean;
  gl: WebGL2RenderingContext;
  extensions: { get: (name: string) => Multisampling };
  textureUtils: { setupRenderBufferStorage: StorageMaker };
};

/**
 * Has three draw for a headset as its chip likes it, and as sharp in depth as
 * the page is. For a headset three keeps depth in 24 bits, by which nothing
 * 10 km away is told apart. And its chip smooths edges only while it draws: a
 * copy of the depth in between would cost more than the picture, and be empty.
 * What asks for one, flames and flares, then finds nothing before them.
 */
export const fitHeadset = (renderer: WebGPURenderer): void => {
  const backend = renderer.backend as unknown as Backend;

  if (backend.isWebGLBackend !== true || !renderer.reversedDepthBuffer) return;

  const { gl, extensions, textureUtils } = backend;
  const setUp = textureUtils.setupRenderBufferStorage.bind(textureUtils);
  const copy = renderer.copyFramebufferToTexture.bind(renderer);

  textureUtils.setupRenderBufferStorage = (
    buffer,
    context,
    samples,
    isMultisampled = false,
  ) => {
    if (!isMultisampled) {
      setUp(buffer, context, samples);

      return;
    }

    const { renderTarget } = context;

    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    extensions
      .get("WEBGL_multisampled_render_to_texture")
      .renderbufferStorageMultisampleEXT(
        gl.RENDERBUFFER,
        renderTarget.samples,
        gl.DEPTH_COMPONENT32F,
        renderTarget.width,
        renderTarget.height,
      );
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      buffer,
    );
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  };
  renderer.copyFramebufferToTexture = (texture, ...place) => {
    // A new one is all zeros: as far away as can be
    if (!("isDepthTexture" in (texture as Texture))) copy(texture, ...place);
  };
};
