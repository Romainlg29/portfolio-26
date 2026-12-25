import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Rules } from "@/dogfight/flight/Rules";
import {
  CELLS,
  CORNERS,
  halfMetersOf,
  type HeightSquare,
} from "@/dogfight/ground/heights";
import { castShadows } from "@/dogfight/ground/shade";
import { KEPT, triangulate } from "@/dogfight/ground/triangulate";
import { SUN_DIRECTION } from "@/dogfight/scene/air";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const rules = new Rules(new WebAssembly.Instance(module));
const { near, far } = rules.readGround();

/** Metres that a mesh is off each of the corners, at most. */
const measureMesh = (
  { heights }: HeightSquare,
  { corners, indices }: ReturnType<typeof triangulate>,
) => {
  const seen = new Uint8Array(heights.length);
  let farthest = 0;
  let cells = 0;

  for (let index = 0; index < indices.length; index += 3) {
    const triangle = [0, 1, 2].map((tip) => {
      const corner = corners[indices[index + tip]!]!;
      const column = corner % CORNERS;

      return {
        column,
        row: (corner - column) / CORNERS,
        height: heights[corner]!,
      };
    });
    const [one, two, three] = triangle as [
      (typeof triangle)[0],
      (typeof triangle)[0],
      (typeof triangle)[0],
    ];
    const area =
      (two.row - one.row) * (three.column - one.column) -
      (two.column - one.column) * (three.row - one.row);

    cells += area / 2;

    const columns = triangle.map(({ column }) => column);
    const rows = triangle.map(({ row }) => row);

    for (let row = Math.min(...rows); row <= Math.max(...rows); row += 1) {
      for (
        let column = Math.min(...columns);
        column <= Math.max(...columns);
        column += 1
      ) {
        const second =
          ((row - one.row) * (three.column - one.column) -
            (column - one.column) * (three.row - one.row)) /
          area;
        const third =
          ((two.row - one.row) * (column - one.column) -
            (two.column - one.column) * (row - one.row)) /
          area;

        if (second < 0 || third < 0 || second + third > 1) continue;

        const height =
          one.height +
          (two.height - one.height) * second +
          (three.height - one.height) * third;
        const at = row * CORNERS + column;

        seen[at] = 1;
        farthest = Math.max(farthest, Math.abs(height - heights[at]!));
      }
    }
  }

  return { farthest, cells, isWhole: seen.every((times) => times === 1) };
};

describe("the ground", () => {
  it("is drawn where the rules have it", () => {
    const half = CELLS / 2;

    for (const square of [near, far]) {
      for (const [column, row] of [
        [half + 60, half + 62],
        [half + 120, half - 100],
        [half - 90, half + 11],
      ] as const) {
        const x = (column - half) * square.cellMeters;
        const z = (row - half) * square.cellMeters;
        const isNear = Math.max(Math.abs(x), Math.abs(z)) < halfMetersOf(near);

        if (square === far && isNear) continue;
        expect(rules.groundHeight(x, z)).toBeCloseTo(
          Math.max(square.heights[row * CORNERS + column]!, 0),
          3,
        );
      }
    }
  });

  it("goes on at the edge of the arena's square just as it was", () => {
    const finer = far.cellMeters / near.cellMeters;
    const first = CELLS / 2 - halfMetersOf(near) / far.cellMeters;

    for (let along = 0; along <= CELLS; along += finer) {
      expect(near.heights[along]).toBe(
        far.heights[first * CORNERS + first + along / finer],
      );
    }
  });
});

describe("its triangles", () => {
  it("cover all of it once, face up, no farther off than they may be", () => {
    const mesh = triangulate(
      near.heights,
      new Float32Array(near.heights.length),
      6,
      () => true,
    );
    const { farthest, cells, isWhole } = measureMesh(near, mesh);

    expect(isWhole).toBe(true);
    expect(cells).toBe(CELLS * CELLS);
    // What is between the middles of the sides may be off a little more
    expect(farthest).toBeLessThan(12);
    expect(mesh.indices.length / 3).toBeLessThan(200_000);
  });

  it("go through every corner that has to be there", () => {
    const flat = new Float32Array(CORNERS * CORNERS);
    const errors = new Float32Array(flat.length);
    const kept = 100 * CORNERS + 37;

    errors[kept] = KEPT;

    const { corners } = triangulate(flat, errors, 1, () => true);

    expect(corners).toContain(kept);
    expect(corners.length).toBeLessThan(100);
  });
});

describe("the shadows", () => {
  it("fall away from the sun, as long as the sun is low", () => {
    const heights = new Float32Array(CORNERS * CORNERS);
    const column = 200;
    const row = 200;

    // A ridge from east to west
    heights.fill(500, row * CORNERS, (row + 1) * CORNERS);

    const { tops } = castShadows(
      { heights, cellMeters: 50 },
      SUN_DIRECTION,
      null,
    );
    const lengthCells =
      ((500 / SUN_DIRECTION.y) * Math.abs(SUN_DIRECTION.z)) / 50;
    const isDark = (rowsAway: number): boolean =>
      tops[(row + rowsAway) * CORNERS + column]! > 0;

    expect(isDark(-1)).toBe(false);
    expect(isDark(Math.floor(lengthCells) - 1)).toBe(true);
    expect(isDark(Math.ceil(lengthCells) + 1)).toBe(false);
  });
});
