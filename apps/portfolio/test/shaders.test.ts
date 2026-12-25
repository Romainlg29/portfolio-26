import {
  Bone,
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
import { keepPipelines } from "@/scene/keepPipelines";

describe("a pipeline", () => {
  it("stays when the last that was drawn by it goes", () => {
    const released: unknown[] = [];
    const release = (pipeline: unknown) => void released.push(pipeline);
    const pipelines = { _releasePipeline: release, _releaseProgram: release };

    keepPipelines({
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
