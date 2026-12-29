import { nothingSolid, solidScene } from "@/dogfight/clouds/solidScene";
import { AfterburnerBatch } from "@aeronautic/afterburner";
import { Countermeasures } from "@aeronautic/countermeasures";
import {
  AlwaysDepth,
  type BufferGeometry,
  type Material,
  type Mesh,
  DepthTexture,
  FloatType,
  FramebufferTexture,
  PerspectiveCamera,
  RenderTarget,
  Scene,
  type Texture,
  type Vector2,
} from "three";
import { WebGPURenderer } from "three/webgpu";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CloudView } from "@/dogfight/clouds/cloudView";
import { fitHeadset } from "@/dogfight/scene/fitHeadset";
import { testDepth } from "@/dogfight/scene/testDepth";

const QUEST =
  "Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 OculusBrowser/41.0 Chrome/138.0 VR Safari/537.36";
const gl = {
  TEXTURE_2D: 0x0de1,
  DEPTH_COMPONENT: 0x1902,
  UNSIGNED_INT: 0x1405,
  FLOAT: 0x1406,
} as const;

/** What a texture on the graphics card holds: at first whatever was there. */
type Card = { depths: ArrayLike<number> | null; fills: number };

/** As much of three as keeps textures, which makes one anew for a new version. */
const createRenderer = () => {
  const made = new Map<Texture, { version: number; textureGPU: Card }>();
  const copied: Texture[] = [];
  let bound: Card | null = null;

  const glTypeOf = (texture: Texture) =>
    texture.type === FloatType ? gl.FLOAT : gl.UNSIGNED_INT;
  const renderer = {
    reversedDepthBuffer: true,
    copyFramebufferToTexture: (texture: Texture) => void copied.push(texture),
    _textures: {
      updateTexture: (texture: Texture) => {
        if (made.get(texture)?.version === texture.version) return;

        made.set(texture, {
          version: texture.version,
          textureGPU: { depths: null, fills: 0 },
        });
      },
    },
    backend: {
      isWebGLBackend: true,
      gl: {
        ...gl,
        texSubImage2D: (...sent: unknown[]) => {
          const [width, height, , type] = sent.slice(4) as number[];
          const depths = sent[8] as ArrayLike<number>;
          const Expected = type === gl.FLOAT ? Float32Array : Uint32Array;

          // As WebGL does, which draws on with an error alone
          if (!(depths instanceof Expected)) throw new Error("wrong numbers");
          if (depths.length < width! * height!) throw new Error("too few");

          bound!.depths = depths;
          bound!.fills += 1;
        },
      },
      state: {
        bindTexture: (_type: number, texture: Card) => {
          bound = texture;
        },
        unbindTexture: () => {
          bound = null;
        },
      },
      get: (texture: Texture) => ({
        textureGPU: made.get(texture)!.textureGPU,
        glFormat: gl.DEPTH_COMPONENT,
        glType: glTypeOf(texture),
      }),
      extensions: { get: () => null },
      textureUtils: { setupRenderBufferStorage: () => {} },
    },
  };

  fitHeadset(renderer as unknown as WebGPURenderer);

  return {
    copied,
    ask: (texture: Texture) =>
      (renderer as unknown as WebGPURenderer).copyFramebufferToTexture(
        texture as FramebufferTexture,
      ),
    cardOf: (texture: Texture) => made.get(texture)!.textureGPU,
    isBound: () => bound !== null,
  };
};

const isFar = ({ depths }: Card, pixels: number): boolean =>
  depths?.length === pixels && Array.from(depths).every((depth) => depth === 0);

describe("the copy of the depth on a headset", () => {
  it.each([
    ["whole numbers", undefined],
    ["floats", FloatType],
  ])("is as far as can be, in %s", (_numbers, type) => {
    const { ask, cardOf, copied, isBound } = createRenderer();
    const depth = new DepthTexture(4, 3, type);

    ask(depth);

    expect(isFar(cardOf(depth), 12)).toBe(true);
    expect(copied).toEqual([]);
    expect(isBound()).toBe(false);
  });

  it("is filled once, and not in each frame", () => {
    const { ask, cardOf } = createRenderer();
    const depth = new DepthTexture(4, 3);

    for (let frame = 0; frame < 5; frame += 1) ask(depth);

    expect(cardOf(depth).fills).toBe(1);
  });

  it("is filled again once its size is another", () => {
    const { ask, cardOf } = createRenderer();
    const depth = new DepthTexture(4, 3);

    ask(depth);
    depth.image.width = 8;
    depth.needsUpdate = true;
    ask(depth);

    expect(isFar(cardOf(depth), 24)).toBe(true);
  });

  it("is filled for each picture that has one", () => {
    const { ask, cardOf } = createRenderer();
    const page = new DepthTexture(4, 3);
    const eyes = new DepthTexture(6, 2);

    ask(page);
    ask(eyes);
    ask(page);

    expect(isFar(cardOf(page), 12) && isFar(cardOf(eyes), 12)).toBe(true);
    expect(cardOf(page).fills).toBe(1);
  });

  it("leaves copies of the colours to three", () => {
    const { ask, copied } = createRenderer();
    const colours = new FramebufferTexture(4, 3);

    ask(colours);

    expect(copied).toEqual([colours]);
  });
});

/** Whether three itself would, for a headset that offers it. */
const smoothsInChip = (target: RenderTarget): boolean => {
  const { backend } = new WebGPURenderer({
    forceWebGL: true,
    canvas: {} as HTMLCanvasElement,
  });

  return (
    backend as unknown as {
      _useMultisampledExtension: (target: RenderTarget) => boolean;
    }
  )._useMultisampledExtension.call({ extensions: { has: () => true } }, target);
};

describe("the picture of what is solid", () => {
  it("is never hidden, but leaves its depth to what is seen through", () => {
    const { material } = new CloudView(1).object as Mesh<
      BufferGeometry,
      Material
    >;

    // WebGL keeps the depth only of what it tests
    expect(material.depthTest && material.depthWrite).toBe(true);
    expect(material.depthFunc).toBe(AlwaysDepth);
  });

  it("is not smoothed inside of a headset's chip, which forgets its depth", () => {
    const { target } = new CloudView(4);

    expect(target.samples).toBe(4);
    expect(smoothsInChip(target)).toBe(false);
    // Three does so for any other picture, or this would tell nothing
    expect(smoothsInChip(new RenderTarget(1, 1, { samples: 4 }))).toBe(true);
  });
});

describe("flames", () => {
  const createFlames = () =>
    new AfterburnerBatch({ preset: "solid-booster", haze: false });

  beforeEach(() => {
    vi.stubGlobal("navigator", { userAgent: QUEST, xr: {} });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("are hidden by what is before them on a headset", () => {
    const flames = createFlames();

    testDepth(flames.mesh);

    expect(flames.mesh.material.depthTest).toBe(true);
    flames.dispose();
  });

  it("still are once the batch has made another material", () => {
    const flames = createFlames();

    testDepth(flames.mesh);

    const { material } = flames.mesh;

    flames.setQuality("low");
    testDepth(flames.mesh);

    expect(flames.mesh.material === material).toBe(false);
    expect(flames.mesh.material.depthTest).toBe(true);
    flames.dispose();
  });

  it("still are where aeronautic turns the test off as it draws", () => {
    const flares = new Countermeasures();
    const { smoke } = flares;
    const camera = new PerspectiveCamera();
    const renderer = {
      info: { frame: 1 },
      getDrawingBufferSize: (size: Vector2) => size.set(1, 1),
    };

    testDepth(flares.group);
    testDepth(flares.group);
    smoke.onBeforeRender(
      renderer as never,
      new Scene(),
      camera,
      smoke.geometry,
      smoke.material,
      null as never,
    );

    expect(smoke.material.depthTest).toBe(true);
    flares.dispose();
  });

  it("are left as aeronautic has them elsewhere", () => {
    vi.stubGlobal("navigator", { userAgent: "Chrome/140.0", xr: {} });

    const flames = createFlames();

    testDepth(flames.mesh);

    expect(flames.mesh.material.depthTest).toBe(false);
    flames.dispose();
  });
});

describe("what smoke ends at in a headset", () => {
  it("is as far as can be, whichever way the depths are kept", () => {
    const depthOf = (): number =>
      (
        solidScene.depth as unknown as {
          value: { image: { data: Float32Array } };
        }
      ).value.image.data[0]!;

    nothingSolid(true);
    expect(depthOf()).toBe(0);
    nothingSolid(false);
    expect(depthOf()).toBe(1);
  });
});
