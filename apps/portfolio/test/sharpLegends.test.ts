import { Mesh, MeshStandardMaterial, Object3D, Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { JetLevel } from "@/quality";

const FINE = { width: 2048 };
const COARSE = { width: 512 };

const loadTexture = vi.hoisted(() => vi.fn());

vi.mock("@/loading", () => ({ loadTexture }));

const createPanel = (): MeshStandardMaterial =>
  new MeshStandardMaterial({
    name: "Panel_Black",
    map: new Texture(COARSE),
    emissiveMap: new Texture(COARSE),
  });

/** What a panel of a level has written on it, in a browser. */
const readPanel = async (level: JetLevel, userAgent: string) => {
  vi.stubGlobal("navigator", { xr: {}, userAgent });

  const { sharpenLegends } = await import("@/jet/sharpLegends");
  const material = createPanel();
  const model = new Object3D().add(new Mesh(undefined, material));

  await sharpenLegends(model, level);

  return [material.map!.image, material.emissiveMap!.image];
};

afterEach(() => {
  vi.unstubAllGlobals();
  loadTexture.mockReset();
});

describe("what is written by the switches", () => {
  it("is as sharp as it was painted in a headset", async () => {
    loadTexture.mockResolvedValue(new Texture(FINE));

    expect(await readPanel(1, "Quest 3S OculusBrowser")).toEqual([FINE, FINE]);
  });

  it("can still be read where the sharp one does not come", async () => {
    loadTexture.mockRejectedValue(new Error("offline"));

    expect(await readPanel(1, "OculusBrowser")).toEqual([COARSE, COARSE]);
  });

  it("is not fetched again for a page, nor for the finest jet", async () => {
    expect(await readPanel(1, "Chrome")).toEqual([COARSE, COARSE]);
    expect(await readPanel(0, "OculusBrowser")).toEqual([COARSE, COARSE]);
    expect(loadTexture).not.toHaveBeenCalled();
  });
});
