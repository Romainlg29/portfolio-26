import { CylinderGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { describe, expect, it } from "vitest";
import { findPieceNear } from "@/desk/connectedPiece";
import { bentLength, measureCord, slackFor } from "@/desk/cordShape";

const TOP_METERS = 0.754;
const LENGTH_METERS = 0.5;

/** A cord along the desk that waves from side to side, as a tube. */
const createCord = () => {
  const cord = new CylinderGeometry(0.004, 0.004, LENGTH_METERS, 6, 40, false);
  const position = cord.getAttribute("position");

  cord.rotateX(Math.PI / 2).translate(0.3, TOP_METERS, 0);

  for (let i = 0; i < position.count; i += 1) {
    const wave = Math.sin((position.getZ(i) / LENGTH_METERS) * Math.PI * 4);

    position.setX(i, position.getX(i) + wave * 0.02);
  }

  return cord;
};

const measure = () => {
  const cord = createCord();
  const points = Array.from(cord.getAttribute("position").array.keys()).slice(
    0,
    cord.getAttribute("position").count,
  );

  return measureCord(cord.getAttribute("position"), points);
};

describe("the mouse's cord", () => {
  it("is found among what it was joined to, seams and all", () => {
    const cord = createCord();
    const other = new CylinderGeometry(0.1, 0.1, 0.2).translate(1, 0.8, 0);
    const desk = mergeGeometries([other, cord]);
    const found = findPieceNear(desk, new Vector3(0.3, TOP_METERS, 0.26));

    expect(found).toHaveLength(cord.getAttribute("position").count);
    expect(Math.min(...found)).toBe(other.getAttribute("position").count);
  });

  it("goes with the mouse at one end, and stays at the other", () => {
    const { bend } = measure();

    expect([...bend.weights.slice(0, 2)]).toEqual([1, 0]);
    expect(bend.weights.at(-2)).toBeCloseTo(0);
    expect(bend.weights.at(-1)).toBeCloseTo(0);
  });

  it("keeps its length as the mouse is pushed, pulled and moved across", () => {
    const { bend } = measure();

    for (const [across, along] of [
      [0, 0],
      [0.05, 0],
      [-0.05, -0.03],
      [0.02, 0.01],
    ] as const) {
      const slack = slackFor(bend, across, along);
      const length = bentLength(bend, across, along, slack);

      expect(Math.abs(length / bend.lengthMeters - 1)).toBeLessThan(0.01);
    }
  });

  it("waves more when the mouse is pushed towards its end", () => {
    const { bend } = measure();

    expect(slackFor(bend, 0, -0.03)).toBeGreaterThan(0.1);
    expect(slackFor(bend, 0, 0.02)).toBeLessThan(-0.1);
  });
});
