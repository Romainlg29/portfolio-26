import { describe, expect, it } from "vitest";
import {
  BoxGeometry,
  type BufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from "three";
import type { Airframe } from "@/dogfight/combat/parts";
import { breakGeometry } from "@/dogfight/scene/breakGeometry";
import { breakWings, copyWing, WingParts } from "@/dogfight/scene/breakableJet";
import { copyHull } from "@/dogfight/scene/breakHull";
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
});

const isLid = ({ material }: Mesh): boolean =>
  !Array.isArray(material) && material.name === "Torn_Metal";

/** Along the jet, of what is drawn: halves share all their points. */
const reachOf = ({ geometry }: Mesh): { min: number; max: number } => {
  const { index, attributes } = geometry;
  const along = Array.from(index?.array ?? [], (corner) =>
    attributes.position!.getZ(corner),
  );

  return { min: Math.min(...along), max: Math.max(...along) };
};

describe("a jet's hull", () => {
  /** A slab along the jet, with a wing's worth at each side. */
  const createHull = (): Object3D => {
    const jet = createJet();
    const hull = new Mesh(
      new BoxGeometry(1.5, 1, 16, 4, 4, 20),
      new MeshBasicMaterial(),
    );
    const hidden = new Mesh(new BoxGeometry(), new MeshBasicMaterial());

    hull.name = "AIRFRAME_Hull";
    hidden.name = "CKPT_Seat";
    jet.add(hull, hidden);
    breakWings(jet);

    return jet;
  };

  it("breaks behind the cockpit, with nothing lost and both ends shut", () => {
    const jet = createHull();
    const whole = jet.getObjectByName("AIRFRAME_Hull") as Mesh;
    const area = areaOf(whole.geometry);
    const { body, nose } = copyHull(jet);
    const front = nose.find((part) => reachOf(part).min === -8)!;
    const behind = body.find((part) => reachOf(part).max === 8)!;

    expect(areaOf(front.geometry) + areaOf(behind.geometry)).toBeCloseTo(
      area,
      3,
    );
    expect(reachOf(front).max).toBeLessThan(-1);
    expect(reachOf(behind).min).toBeGreaterThan(-4);
    for (const parts of [nose, body]) {
      expect(parts.some((part) => isLid(part))).toBe(true);
    }
    // The jet that flies is not touched
    expect(areaOf(whole.geometry)).toBe(area);
  });

  it("leaves out its wings, and what nobody sees from outside", () => {
    const jet = createHull();
    const seat = jet.getObjectByName("CKPT_Seat") as Mesh;
    const wings = copyWing(jet, "leftWing").map(({ geometry }) => geometry);
    const { body, nose } = copyHull(jet);

    for (const { geometry } of [...body, ...nose]) {
      expect(geometry).not.toBe(seat.geometry);
      expect(wings).not.toContain(geometry);
    }
  });
});
