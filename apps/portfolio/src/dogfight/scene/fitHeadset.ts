import type { DepthTexture, Texture } from "three";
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

/** Three's own way to WebGL's state, which it remembers. */
type State = {
  bindTexture: (type: number, texture: WebGLTexture) => void;
  unbindTexture: () => void;
};

/** A texture on the graphics card, and in what numbers it takes its pixels. */
type Made = { textureGPU: WebGLTexture; glFormat: number; glType: number };

/** The parts of three 0.187's WebGL backend that keep a picture's depth. */
type Backend = {
  isWebGLBackend?: boolean;
  gl: WebGL2RenderingContext;
  state: State;
  get: (texture: Texture) => Made;
  extensions: { get: (name: string) => Multisampling };
  textureUtils: { setupRenderBufferStorage: StorageMaker };
};

/** What makes a texture on the graphics card, and anew once its size is another. */
type Textures = { updateTexture: (texture: Texture) => void };

const isDepth = (texture: Texture): texture is DepthTexture =>
  "isDepthTexture" in texture;

/**
 * Fills a texture of depths with zeros: as far away as can be. They are sent and
 * not cleared, as that takes a framebuffer of its own. This runs while a picture is
 * drawn, and a headset's chip may forget the depth of one that it is taken from.
 */
const sendFar = (
  { gl, state }: Backend,
  { textureGPU, glFormat, glType }: Made,
  { width, height }: Size,
): void => {
  const Numbers = glType === gl.FLOAT ? Float32Array : Uint32Array;

  state.bindTexture(gl.TEXTURE_2D, textureGPU);
  gl.texSubImage2D(
    gl.TEXTURE_2D,
    0,
    0,
    0,
    width,
    height,
    glFormat,
    glType,
    new Numbers(width * height),
  );
  state.unbindTexture();
};

/**
 * Has three draw for a headset as its chip likes it, and as sharp in depth as
 * the page is. For a headset three keeps depth in 24 bits, by which nothing
 * 10 km away is told apart. And its chip smooths edges only while it draws: a
 * copy of the depth in between would cost more than the picture, and be empty.
 * What asks for one then finds nothing before it, so it has to be hidden in
 * another way: flames by `testFlames`.
 */
export const fitHeadset = (renderer: WebGPURenderer): void => {
  const backend = renderer.backend as unknown as Backend;

  if (backend.isWebGLBackend !== true || !renderer.reversedDepthBuffer) return;

  const { gl, extensions, textureUtils } = backend;
  const { _textures: textures } = renderer as unknown as {
    _textures: Textures;
  };
  const filled = new WeakSet<WebGLTexture>();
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
    if (!isDepth(texture)) {
      copy(texture, ...place);

      return;
    }

    // What is in a new one is not said: Chrome has all be right before the eye
    textures.updateTexture(texture);

    const made = backend.get(texture);

    if (filled.has(made.textureGPU)) return;

    filled.add(made.textureGPU);
    sendFar(backend, made, texture.image as Size);
  };
};
