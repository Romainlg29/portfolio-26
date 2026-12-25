import {
  Bone,
  BufferGeometry,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Scene,
  Skeleton,
  Texture,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { PlanarReflection } from "@/hangar/PlanarReflection";
import { JetMaterial } from "@/jet/JetMaterial";
import { joinToBones } from "@/jet/joinToBones";
import { shareBufferNames } from "@/scene/shareBufferNames";
import { sharePipelines } from "@/scene/sharePipelines";

/** Names a builder is asked to give the buffers of its nodes. */
const buildWith = (renderer: WebGPURenderer, ids: readonly number[]) => {
  const { backend } = renderer as unknown as {
    backend: {
      createNodeBuilder: () => {
        getUniformFromNode: (node: object, type: string) => string;
      };
    };
  };
  const builder = backend.createNodeBuilder();
  const nodes = ids.map((id) => ({ id }));

  return [...nodes, ...nodes].map((node) =>
    builder.getUniformFromNode(node, "buffer"),
  );
};

type NamedNode = { id: number; name?: string };

/** As three's: it names a node's buffer by the node's own number. */
const createWebGLBackend = () => {
  const backend = {
    createNodeBuilder: () => {
      const data = new Map<NamedNode, { uniformGPU: { name: string } }>();

      return {
        globalCache: {},
        getUniformFromNode: (node: NamedNode, _type: string) => {
          node.name = `NodeBuffer_${node.id}`;
          data.set(node, { uniformGPU: { name: node.name } });

          return { name: `buffer${node.id}` };
        },
        getDataFromNode: (node: NamedNode) => data.get(node)!,
        getUniforms: () => [...data.keys()].map(({ name }) => name),
      };
    },
  };

  shareBufferNames({ backend } as unknown as WebGPURenderer);

  return backend;
};

describe("what draws can share a pipeline", () => {
  it("names a shader's buffers by their order, not by the page's count", () => {
    const renderer = {
      backend: {
        isWebGPUBackend: true,
        createNodeBuilder: () => ({
          getUniformFromNode: (
            _node: object,
            _type: string,
            _stage: string,
            name: string,
          ) => name,
        }),
      },
    } as unknown as WebGPURenderer;

    shareBufferNames(renderer);

    const first = buildWith(renderer, [7, 12]);

    expect(first).toEqual(buildWith(renderer, [104, 230]));
    // Told apart in one shader, and the same in its two stages
    expect(new Set(first.slice(0, 2)).size).toBe(2);
    expect(first.slice(2)).toEqual(first.slice(0, 2));
  });

  it("names them so on WebGL too, where a node keeps the name it was given", () => {
    const { createNodeBuilder } = createWebGLBackend();
    const [bones, places] = [{ id: 7 }, { id: 12 }];
    const first = createNodeBuilder();
    const second = createNodeBuilder();

    expect(first.getUniformFromNode(bones, "buffer").name).toBe("buffer0");
    // Second in another shader, that is built before the first is written
    second.getUniformFromNode(places, "buffer");
    second.getUniformFromNode(bones, "buffer");

    expect(first.getDataFromNode(bones).uniformGPU.name).toBe("NodeBuffer_0");
    expect(first.getUniforms()).toEqual(["NodeBuffer_0"]);
    expect(second.getUniforms()).toEqual(["NodeBuffer_0", "NodeBuffer_1"]);
  });
});

describe("a pipeline", () => {
  it("is told by what of a geometry is read, not by all there is on it", () => {
    const getGeometryCacheKey = () => "all the names";
    const backend = {
      isWebGPUBackend: true,
      getRenderCacheKey: (drawn: { getGeometryCacheKey: () => string }) =>
        `side,${drawn.getGeometryCacheKey()}`,
      attributeUtils: {
        createShaderVertexBuffers: ({ read }: { read: string }) => [read],
      },
    };
    const renderer = { backend, _pipelines: {} };
    const keyOf = (read: string): string => {
      const drawn = {
        geometry: new BufferGeometry(),
        getGeometryCacheKey,
        read,
      };

      return backend.getRenderCacheKey(drawn);
    };

    sharePipelines(renderer as unknown as WebGPURenderer);

    expect(keyOf("shorts")).toBe(keyOf("shorts"));
    expect(keyOf("shorts")).not.toBe(keyOf("bytes"));
  });

  it("stays when the last that was drawn by it goes", () => {
    const released: unknown[] = [];
    const release = (pipeline: unknown) => void released.push(pipeline);
    const pipelines = { _releasePipeline: release, _releaseProgram: release };

    sharePipelines({
      backend: {},
      _pipelines: pipelines,
    } as unknown as WebGPURenderer);
    pipelines._releasePipeline("the jet's");
    pipelines._releaseProgram("the jet's");

    expect(released).toEqual([]);
  });
});

describe("the jet's shaders", () => {
  it("bind the petals and the controls to as many bones", () => {
    const countOf = (names: readonly string[]): number => {
      const model = new Object3D();
      const bones = names.map(() => new Bone());
      const mesh = new Mesh(new PlaneGeometry(), new MeshStandardMaterial());

      model.add(...bones);

      const joined = joinToBones(
        model,
        [{ mesh, matrix: new Matrix4(), bone: 0 }],
        new Skeleton(bones),
        mesh.material,
      );

      joined.skeleton.update();

      return joined.skeleton.bones.length;
    };

    expect(countOf(["a petal"])).toBe(countOf(["a button", "a lever"]));
  });

  it("draw the jet's finishes with the same nodes, whatever they read", () => {
    const worn = new MeshStandardMaterial({ map: new Texture() });
    const plain = new JetMaterial(new MeshStandardMaterial(), false);
    const textured = new JetMaterial(worn, true);

    expect(textured.colorNode).toBe(plain.colorNode);
    expect(textured.normalNode).toBe(plain.normalNode);
    expect(textured.emissiveNode).toBe(plain.emissiveNode);
  });

  it("keep the reflection in the colours of the picture", () => {
    // Otherwise three makes a material's pipeline again at each of the two
    const { target } = new PlanarReflection(0, 0.5).passOf(new Scene());

    expect(target?.texture.colorSpace).toBe(LinearSRGBColorSpace);
  });
});
