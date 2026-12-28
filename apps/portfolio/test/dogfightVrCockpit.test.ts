import {
  CustomBlending,
  Group,
  PerspectiveCamera,
  SrcColorFactor,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { OWN_METERS } from "@/dogfight/scene/sight";
import { NightSight } from "@/dogfight/vr/NightSight";
import { ORDER } from "@/dogfight/vr/overlay";

describe("the night view in a headset", () => {
  it("is round the head, however the jet lies, and only when it is on", () => {
    const night = new NightSight();
    const inside = new Group();
    const camera = new PerspectiveCamera();

    inside.position.set(10, 20, 30);
    inside.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), 1);
    inside.add(night);
    camera.position.set(1, 2, 3);
    camera.updateMatrixWorld();

    night.follow(camera, inside, false);
    expect(night.visible).toBe(false);

    night.follow(camera, inside, true);
    inside.updateMatrixWorld();
    expect(night.visible).toBe(true);
    expect(
      night.getWorldPosition(new Vector3()).distanceTo(camera.position),
    ).toBeCloseTo(0);
  });

  it("tints what is past the pilot's jet, under all that is read", () => {
    const { material, geometry, renderOrder } = new NightSight();

    geometry.computeBoundingSphere();
    expect(geometry.boundingSphere!.radius).toBeCloseTo(OWN_METERS);
    expect(material).toMatchObject({
      depthTest: true,
      depthWrite: false,
      blending: CustomBlending,
      blendDst: SrcColorFactor,
    });
    expect(renderOrder).toBeLessThan(ORDER.blackout);
    expect(renderOrder).toBeLessThan(ORDER.visor);
    expect(renderOrder).toBeLessThan(ORDER.ray);
  });
});
