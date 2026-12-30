import { describe, expect, it } from "vitest";
import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Vector3,
} from "three";
import { type Airframe, NO_DAMAGE } from "@/dogfight/combat/parts";
import type { LoosePieceName, Suffered } from "@/dogfight/combat/pieces";
import { breakGeometry } from "@/dogfight/scene/breakGeometry";
import {
  breakWings,
  copyPiece,
  WingParts,
} from "@/dogfight/scene/breakableJet";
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

const suffer = (
  airframe: Airframe,
  damage: Partial<Suffered["damage"]> = {},
): Suffered => ({ airframe, damage: { ...NO_DAMAGE, ...damage } });

/** How far out of its left wing there is anything to see. */
const outerEnd = (jet: Object3D): number =>
  Math.max(
    ...meshesOf(jet)
      .filter(
        ({ visible, name }) => visible && name.startsWith("AIRFRAME_Skin"),
      )
      .flatMap(({ geometry }) =>
        Array.from(
          geometry.index!.array,
          (corner) => -geometry.attributes.position!.getX(corner),
        ),
      ),
  );

describe("a jet's wings", () => {
  it("look whole until one is lost, which takes its flap along", () => {
    const jet = createJet();

    breakWings(jet);

    const parts = new WingParts(jet);

    parts.show(suffer([1, 1, 1, 1, 1]));
    // The body, both wings and the flap
    expect(seen(jet)).toBe(4);

    parts.show(suffer([0, 1, 1, 1, 1]));
    // The body, the right wing and the torn end
    expect(seen(jet)).toBe(3);

    parts.show(suffer([1, 1, 1, 1, 1]));
    expect(seen(jet)).toBe(4);
  });

  it("lose the tip first, then a piece of the leading edge", () => {
    const jet = createJet();

    breakWings(jet);

    const parts = new WingParts(jet);
    const areaAt = (wholeness: number): number => {
      parts.show(suffer([wholeness, 1, 1, 1, 1]));

      return meshesOf(jet)
        .filter(({ visible, name }) => visible && !name.includes("Stump"))
        .reduce((area, { geometry }) => area + areaOf(geometry), 0);
    };
    const whole = areaAt(1);

    expect(outerEnd(jet)).toBeCloseTo(6.5);
    expect(areaAt(0.8)).toBe(whole);

    const withoutTip = areaAt(0.6);

    expect(outerEnd(jet)).toBeLessThan(5.6);
    expect(withoutTip).toBeLessThan(whole - 10);

    const withoutEdge = areaAt(0.3);

    expect(outerEnd(jet)).toBeLessThan(5.6);
    expect(withoutEdge).toBeLessThan(withoutTip - 1);
    expect(areaAt(0)).toBeLessThan(withoutEdge - 10);
    expect(areaAt(1)).toBe(whole);
  });

  it("are shown right again after all of the jet was", () => {
    const jet = createJet();

    breakWings(jet);

    const parts = new WingParts(jet);

    parts.show(suffer([0, 1, 1, 1, 1]));
    for (const mesh of meshesOf(jet)) mesh.visible = true;
    parts.show(suffer([0, 1, 1, 1, 1]));
    expect(seen(jet)).toBe(3);
  });

  it("have a piece for each that comes off, in the jet's own frame", () => {
    const jet = createJet();

    breakWings(jet);
    for (const name of ["leftWing", "leftTip", "leftEdge"] as const) {
      const piece = copyPiece(jet, name);

      expect(piece.length, name).toBeGreaterThan(0);
      for (const mesh of piece) {
        const { x } = new Box3().setFromObject(mesh).getCenter(new Vector3());

        expect(x, name).toBeLessThan(-3);
      }
    }
  });
});

describe("what comes off by itself", () => {
  const PANEL: LoosePieceName = "rightElevon";

  it("is a panel of an elevon, with the wing still there", () => {
    const jet = createJet();
    const hinge = new Object3D();

    hinge.name = "CTRL_Elevon_Outer_R";
    hinge.position.set(4, 0, 3.4);
    hinge.add(new Mesh(new BoxGeometry(1, 0.1, 0.4), new MeshBasicMaterial()));
    jet.add(hinge);
    breakWings(jet);

    const parts = new WingParts(jet);
    const panel = hinge.children[0]!;

    parts.show(suffer([1, 1, 1, 1, 1]));
    expect(panel.visible).toBe(true);
    parts.show(
      suffer([1, 1, 1, 1, 1], { systems: [1, 0.2, 1, 1, 1, 1, 1, 1, 1] }),
    );
    expect(panel.visible).toBe(false);
    expect(outerEnd(jet)).toBeCloseTo(6.5);
    expect(copyPiece(jet, PANEL)).toHaveLength(1);
  });
});

const isLid = ({ material }: Mesh): boolean =>
  !Array.isArray(material) && material.name === "Torn_Metal";

/** Along the jet, of what is drawn. */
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
      new BoxGeometry(1.5, 1, 14, 4, 4, 20),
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
    const front = nose.find((part) => reachOf(part).min === -7)!;
    const behind = body.find((part) => reachOf(part).max === 7)!;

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
    const wings = copyPiece(jet, "leftWing").map(({ geometry }) => geometry);
    const { body, nose } = copyHull(jet);

    for (const { geometry } of [...body, ...nose]) {
      expect(geometry).not.toBe(seat.geometry);
      expect(wings).not.toContain(geometry);
    }
  });
});
