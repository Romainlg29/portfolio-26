import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Rules } from "@/dogfight/flight/Rules";
import { halfMetersOf } from "@/dogfight/ground/heights";
import { castShadows, lightGround } from "@/dogfight/ground/shade";
import { SUN_DIRECTION } from "@/dogfight/scene/air";

const module = new WebAssembly.Module(
  readFileSync(new URL("../src/dogfight/flight/rules.wasm", import.meta.url)),
);
const rules = new Rules(new WebAssembly.Instance(module));
const { near, far } = rules.readGround();

type Tile = {
  boundingVolume: { box: number[] };
  geometricError: number;
  content: { uri: string };
  children?: Tile[];
};

const folder = new URL("../public/tiles/ground/", import.meta.url);
const { root } = JSON.parse(
  readFileSync(new URL("tileset.json", folder), "utf8"),
) as { root: Tile };

const withChildren = (tile: Tile): Tile[] => [
  tile,
  ...(tile.children ?? []).flatMap((child) => withChildren(child)),
];
const tiles = withChildren(root);

type Contents = {
  accessors: { count: number }[];
  bufferViews: { byteOffset: number }[];
  nodes: { name: string; translation: number[]; scale: number[] }[];
};

/** Reads the corners of a tile's triangles, in metres about the middle. */
const readCorners = (file: Buffer) => {
  const length = file.readUInt32LE(12);
  const { accessors, bufferViews, nodes } = JSON.parse(
    file.toString("utf8", 20, 20 + length),
  ) as Contents;
  const { name, translation, scale } = nodes[0]!;
  const start = 28 + length + bufferViews[0]!.byteOffset;
  const read = (corner: number, axis: number): number =>
    file.readInt16LE(start + corner * 8 + axis * 2) * scale[axis]! +
    translation[axis]!;

  return {
    name,
    /** What its heights are counted in */
    stepMeters: scale[1]!,
    corners: Array.from({ length: accessors[0]!.count }, (_unused, corner) => ({
      x: read(corner, 0),
      y: read(corner, 1),
      z: read(corner, 2),
    })),
  };
};

describe("the ground", () => {
  it("is drawn where the rules have it", () => {
    for (const square of [near, far]) {
      const half = square.cells / 2;

      for (const [column, row] of [
        [half + 60, half + 62],
        [half + 120, half - 100],
        [half - 90, half + 11],
        // For the island's: Monte Cinto's side, Cap Corse, and the far south
        [half + 230, half - 150],
        [half + 620, half - 560],
        [half + 400, half + 700],
      ] as const) {
        const x = (column - half) * square.cellMeters;
        const z = (row - half) * square.cellMeters;
        const isNear = Math.max(Math.abs(x), Math.abs(z)) < halfMetersOf(near);

        if ((square === far) === isNear) continue;
        expect(rules.groundHeight(x, z)).toBeCloseTo(
          Math.max(square.heights[row * (square.cells + 1) + column]!, 0),
          3,
        );
      }
    }
  });

  it("is the same land for a computer that reads fewer heights", () => {
    const { far: fewer } = rules.readGround(2);

    expect(halfMetersOf(fewer)).toBe(halfMetersOf(far));
    for (const [column, row] of [
      [630, 480],
      [800, 230],
      [700, 860],
    ] as const) {
      expect(fewer.heights[row * (fewer.cells + 1) + column]).toBe(
        far.heights[2 * row * (far.cells + 1) + 2 * column],
      );
    }
  });

  it("is all on the map, with the sea round it", () => {
    const corners = far.cells + 1;
    let farthest = 0;

    for (const [at, height] of far.heights.entries()) {
      if (height <= 0) continue;
      const column = (at % corners) - far.cells / 2;
      const row = Math.floor(at / corners) - far.cells / 2;

      farthest = Math.max(farthest, Math.hypot(column, row) * far.cellMeters);
    }
    expect(farthest).toBeGreaterThan(110_000);
    expect(farthest).toBeLessThan(rules.mapMeters);
  });

  it("goes on at the edge of the arena's square just as it was", () => {
    const finer = far.cellMeters / near.cellMeters;
    const corners = far.cells + 1;
    const first = far.cells / 2 - halfMetersOf(near) / far.cellMeters;

    for (let along = 0; along <= near.cells; along += finer) {
      expect(near.heights[along]).toBe(
        far.heights[first * corners + first + along / finer],
      );
    }
  });
});

describe("its light", () => {
  const { near: light, far: farLight } = lightGround(
    { near, far },
    SUN_DIRECTION,
  );
  const skyAt = (at: number): number => farLight.texels[at * 4 + 3]!;

  it("has four bytes for each corner of both squares", () => {
    expect(light.texels).toHaveLength((near.cells + 1) ** 2 * 4);
    expect(farLight.texels).toHaveLength((far.cells + 1) ** 2 * 4);
  });

  it("tells of the coast in the sea, and is level and lit far from it", () => {
    // A corner of the map, in the open sea
    expect([...farLight.texels.subarray(0, 3)]).toEqual([128, 128, 128]);
    expect(skyAt(0)).toBe(0);

    const shore = far.heights.findIndex(
      (height, at) => height <= 0 && far.heights[at + 1]! > 0,
    );

    expect(skyAt(shore)).toBeGreaterThan(0);
  });
});

describe("its tiles", () => {
  it("have their corners on the ground that is flown into", () => {
    let farthest = 0;
    let rolledOn = 0;

    for (const { content } of tiles) {
      const [path] = content.uri.split("?");
      const { name, corners, stepMeters } = readCorners(
        readFileSync(new URL(path!, folder)),
      );
      const { heights, cells, cellMeters } = name === "near" ? near : far;
      const seen = new Set<number>();

      for (const { x, y, z } of corners) {
        const column = Math.round(x / cellMeters + cells / 2);
        const row = Math.round(z / cellMeters + cells / 2);
        const at = row * (cells + 1) + column;

        // Its skirts come after, and hang from the same corners
        if (!seen.has(at)) {
          const flown = rules.groundHeight(x, z);

          // Round an airfield a fine tile lies as it is rolled on, but for what it rounds
          if (stepMeters < 1 && flown > 0) {
            rolledOn += 1;
            expect(Math.abs(y - flown)).toBeLessThan(stepMeters);
          } else farthest = Math.max(farthest, Math.abs(y - heights[at]!));
        }
        seen.add(at);
      }
    }
    expect(farthest).toBeLessThan(0.001);
    expect(rolledOn).toBeGreaterThan(100);
  });

  it("have addresses that change with what is in them", () => {
    for (const { content } of tiles) {
      const [path, version] = content.uri.split("?v=");
      const file = readFileSync(new URL(path!, folder));

      expect(createHash("sha256").update(file).digest("hex").slice(0, 8)).toBe(
        version,
      );
    }
  });

  it("get finer from one to those in its place", () => {
    const areFiner = tiles.every(({ geometricError, children = [] }) =>
      children.every((child) => child.geometricError < geometricError),
    );

    expect(tiles.length).toBeGreaterThan(50);
    expect(areFiner).toBe(true);
  });
});

describe("the shadows", () => {
  it("fall away from the sun, as long as the sun is low", () => {
    const cells = 512;
    const corners = cells + 1;
    const heights = new Float32Array(corners * corners);
    const column = 200;
    const row = 200;

    // A ridge from east to west
    heights.fill(500, row * corners, (row + 1) * corners);

    const { tops } = castShadows(
      { heights, cells, cellMeters: 50 },
      SUN_DIRECTION,
      null,
    );
    const lengthCells =
      ((500 / SUN_DIRECTION.y) * Math.abs(SUN_DIRECTION.z)) / 50;
    const isDark = (rowsAway: number): boolean =>
      tops[(row + rowsAway) * corners + column]! > 0;

    expect(isDark(-1)).toBe(false);
    expect(isDark(Math.floor(lengthCells) - 1)).toBe(true);
    expect(isDark(Math.ceil(lengthCells) + 1)).toBe(false);
  });
});
