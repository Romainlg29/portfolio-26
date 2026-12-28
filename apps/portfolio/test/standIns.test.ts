import { type InstancedMesh, type Mesh, Object3D, SkinnedMesh } from "three";
import { describe, expect, it, vi } from "vitest";
import { JetMaterial } from "@/jet/JetMaterial";
import { SheerMaterial } from "@/jet/SheerMaterial";
import { createJetStandIn, createStoresStandIn } from "@/jet/standIns";
import { MOST_OF_A_KIND, StoreRack } from "@/jet/StoreRack";
import { meshesOf } from "@/scene/meshesOf";

// The models' decoder starts its workers as it is imported
vi.hoisted(() => vi.stubGlobal("Worker", vi.fn()));

describe("what stands in for the files to come", () => {
  it("has each way of drawing that the finer jets have", () => {
    const meshes = meshesOf(createJetStandIn());
    const has = (isOne: (mesh: Mesh) => boolean): boolean =>
      meshes.some((mesh) => isOne(mesh));

    expect(has(({ material }) => material instanceof SheerMaterial)).toBe(true);
    expect(has(({ name }) => name.startsWith("CKPT_Controls"))).toBe(true);
    expect(has(({ name }) => name.startsWith("NOZ_Petals"))).toBe(true);
    expect(
      has(
        (mesh) =>
          mesh.material instanceof JetMaterial &&
          !(mesh instanceof SkinnedMesh),
      ),
    ).toBe(true);
  });

  it("has as many places for a store as there are in the bay and under wings", () => {
    const stores = meshesOf(createStoresStandIn()) as InstancedMesh[];

    // A pylon, of the two sides that a finish can have, and the two racks
    expect(stores).toHaveLength(4);
    for (const { instanceMatrix } of stores) {
      expect(instanceMatrix.count).toBe(MOST_OF_A_KIND);
    }
  });
});

describe("the rack", () => {
  it("goes from the coarser jet to the finer one with all that is on it", () => {
    const rack = new StoreRack(new Object3D());
    const [coarse, fine] = [new Object3D(), new Object3D()];

    rack.moveTo(coarse);
    rack.moveTo(fine);

    expect(coarse.children).toEqual([]);
    expect(fine.children).toEqual([rack.bay, rack.wings]);
  });
});
