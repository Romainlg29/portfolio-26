import {
  BoxGeometry,
  type BufferGeometry,
  type InstancedMesh,
  Matrix4,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { ShownJet, type ShownMissile } from "@/dogfight/combat/ShownFight";
import { MissileBodies, MOST_MISSILES } from "@/dogfight/scene/MissileBodies";
import type { ShapeName } from "@/dogfight/scene/storeShapes";

/** Two metres long, and hung by its upper side. */
const createHung = (): BufferGeometry =>
  new BoxGeometry(0.2, 0.2, 2).translate(0, -0.1, 0);

const missile = (kind: ShownMissile["kind"], x: number): ShownMissile => ({
  follower: {
    position: new Vector3(x, 3000, 0),
    velocity: new Vector3(500, 0, 0),
  },
  kind,
  isBurning: true,
});

const show = (missiles: readonly ShownMissile[]) => {
  const bodies = new MissileBodies(
    new Map<ShapeName, BufferGeometry>([
      ["aam_long_range", createHung()],
      ["aam_short_range", createHung()],
    ]),
  );
  const own = new ShownJet();

  own.position.set(0, 3000, 0);
  bodies.follow({ missiles: new Map(missiles.entries()), own, foe: own });

  return new Map(
    (bodies.children as InstancedMesh[]).map((mesh) => [mesh.name, mesh]),
  );
};

describe("the missiles in the air", () => {
  it("are each of their own kind", () => {
    const drawn = show([
      missile("aam_long_range", 10),
      missile("aam_short_range", 20),
      missile("aam_long_range", 30),
    ]);

    expect(drawn.get("aam_long_range")!.count).toBe(2);
    expect(drawn.get("aam_short_range")!.count).toBe(1);
  });

  it("fly nose first, about their own middle", () => {
    const drawn = show([missile("aam_long_range", 10)]);
    const place = new Matrix4();

    drawn.get("aam_long_range")!.getMatrixAt(0, place);

    const [middle, nose] = [
      new Vector3(0, -0.1, 0),
      new Vector3(0, -0.1, -1),
    ].map((point) => point.applyMatrix4(place)) as [Vector3, Vector3];

    expect(middle.distanceTo(new Vector3(10, 0, 0))).toBeCloseTo(0);
    expect(nose.distanceTo(new Vector3(11, 0, 0))).toBeCloseTo(0);
  });

  it("are no more than there is room for", () => {
    const all = Array.from({ length: MOST_MISSILES + 3 }, (_one, index) =>
      missile("aam_short_range", index),
    );

    expect(show(all).get("aam_short_range")!.count).toBe(MOST_MISSILES);
  });
});
