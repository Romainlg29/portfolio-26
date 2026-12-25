import { describe, expect, it } from "vitest";
import {
  BoxGeometry,
  type BufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from "three";
import { ShownJet } from "@/dogfight/combat/ShownFight";
import type { Airframe } from "@/dogfight/combat/parts";
import { breakGeometry } from "@/dogfight/scene/breakGeometry";
import { breakWings, copyWing, WingParts } from "@/dogfight/scene/breakableJet";
import { LooseWing } from "@/dogfight/scene/LooseWing";
import { meshesOf } from "@/scene/meshesOf";

const areaOf = (geometry: BufferGeometry): number => {
  const { index, attributes } = geometry;
  const [corner, along, across] = [new Vector3(), new Vector3(), new Vector3()];
  let area = 0;

  for (let i = 0; i < index!.count; i += 3) {
    corner.fromBufferAttribute(attributes.position!, index!.getX(i));
    along
      .fromBufferAttribute(attributes.position!, index!.getX(i + 1))
      .sub(corner);
    across
      .fromBufferAttribute(attributes.position!, index!.getX(i + 2))
      .sub(corner);
    area += along.cross(across).length() / 2;
  }

  return area;
};

/** Wings of a slab, with a flap out on the left one that turns by itself. */
const createJet = (): Object3D => {
  const jet = new Object3D();
  const skin = new Mesh(
    new BoxGeometry(13, 0.3, 6, 12, 1, 12),
    new MeshBasicMaterial(),
  );
  const flap = new Object3D();

  skin.name = "AIRFRAME_Skin";
  flap.position.set(-5, 0, 3.2);
  flap.add(new Mesh(new BoxGeometry(1, 0.1, 0.4), new MeshBasicMaterial()));
  jet.add(skin, flap);

  return jet;
};

const seen = (jet: Object3D): number =>
  meshesOf(jet).filter(({ visible }) => visible).length;

describe("breaking a geometry", () => {
  it("keeps all of its skin, and closes at the same points", () => {
    const box = new BoxGeometry(4, 1, 1);
    const { kept, broken, rim } = breakGeometry(
      box,
      new Matrix4(),
      ({ x }) => x - 0.5,
    )!;

    expect(areaOf(kept) + areaOf(broken)).toBeCloseTo(areaOf(box));
    expect(areaOf(broken)).toBeCloseTo(4 * 1.5 + 1);
    for (const { x } of rim) expect(x).toBeCloseTo(0.5);
  });

  it("leaves alone what the cut does not reach", () => {
    const cut = ({ x }: Vector3): number => x - 9;

    expect(breakGeometry(new BoxGeometry(), new Matrix4(), cut)).toBeNull();
  });
});

describe("a jet's wings", () => {
  const leftGone: Airframe = [0, 1, 1, 1, 1];

  it("look whole until one is lost, which takes its flap along", () => {
    const jet = createJet();

    breakWings(jet);

    const parts = new WingParts(jet);

    parts.show([0.1, 1, 1, 1, 1]);
    // The body, both wings and the flap
    expect(seen(jet)).toBe(4);

    parts.show(leftGone);
    // The body, the right wing and the torn end
    expect(seen(jet)).toBe(3);

    parts.show([1, 1, 1, 1, 1]);
    expect(seen(jet)).toBe(4);
    expect(copyWing(jet, "leftWing")).toHaveLength(3);
  });

  it("leave where they were, fall behind and come down", () => {
    const jet = new ShownJet();
    const wing = new LooseWing([], "leftWing");

    jet.position.set(100, 4000, 0);
    jet.velocity.set(0, 0, -250);
    jet.attitude.copy(new Quaternion());
    wing.breakOff(jet);
    wing.fall(jet.position, 0);
    expect(wing.visible).toBe(true);
    expect(wing.position.x).toBeLessThan(-4);

    for (let i = 0; i < 120; i += 1) {
      jet.position.addScaledVector(jet.velocity, 1 / 60);
      wing.fall(jet.position, 1 / 60);
    }
    expect(wing.position.z).toBeGreaterThan(100);
    expect(wing.position.y).toBeLessThan(0);

    wing.vanish();
    expect(wing.visible).toBe(false);
  });
});
