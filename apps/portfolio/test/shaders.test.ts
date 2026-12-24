import {
  LinearSRGBColorSpace,
  MeshStandardMaterial,
  Scene,
  Texture,
} from "three";
import type { WebGPURenderer } from "three/webgpu";
import { describe, expect, it } from "vitest";
import { PlanarReflection } from "@/hangar/PlanarReflection";
import { JetMaterial } from "@/jet/JetMaterial";
import { shareBufferNames } from "@/scene/shareBufferNames";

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

  it("draws the jet's finishes with the same nodes, whatever they read", () => {
    const worn = new MeshStandardMaterial({ map: new Texture() });
    const plain = new JetMaterial(new MeshStandardMaterial(), false);
    const textured = new JetMaterial(worn, true);

    expect(textured.colorNode).toBe(plain.colorNode);
    expect(textured.normalNode).toBe(plain.normalNode);
    expect(textured.emissiveNode).toBe(plain.emissiveNode);
  });

  it("keeps the reflection in the colours of the picture", () => {
    // Otherwise three makes a material's pipeline again at each of the two
    const { target } = new PlanarReflection(0, 0.5).passOf(new Scene());

    expect(target?.texture.colorSpace).toBe(LinearSRGBColorSpace);
  });
});
