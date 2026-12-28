import { Object3D, PerspectiveCamera, Scene } from "three";
import { describe, expect, it } from "vitest";
import { NearVolumes } from "@/dogfight/scene/NearVolumes";

const create = () => {
  const scene = new Scene();
  const volumes = new NearVolumes(scene, new PerspectiveCamera());
  const flames = new Object3D();

  flames.userData.afterburnerBatch = {};

  return { scene, volumes, flames };
};

describe("the flames of a jet", () => {
  it("are drawn by half the pixels while it is near, and by all once it is far", () => {
    const { scene, volumes, flames } = create();

    volumes.take(flames, 40);
    volumes.follow();
    expect(flames.parent).toBe(volumes.pass.scene);
    expect(volumes.visible).toBe(true);

    volumes.take(flames, 4000);
    volumes.follow();
    expect(flames.parent).toBe(scene);
    expect(volumes.visible).toBe(false);
  });

  it("cost nothing while they are out", () => {
    const { volumes, flames } = create();

    flames.visible = false;
    volumes.take(flames, 40);
    volumes.follow();

    expect(volumes.visible).toBe(false);
  });

  it("are shown in both places before the first fight, hidden or not", () => {
    const { scene, volumes, flames } = create();

    volumes.take(flames, 40);
    for (const isNear of [true, false]) {
      flames.visible = false;
      volumes.rehearse(isNear);
      expect(flames.visible).toBe(true);
      expect(flames.parent).toBe(isNear ? volumes.pass.scene : scene);
      expect(volumes.visible).toBe(isNear);
    }
  });
});
