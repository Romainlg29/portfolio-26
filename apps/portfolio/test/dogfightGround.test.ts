import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Rules } from "@/dogfight/flight/Rules";
import { CELLS, CORNERS, halfMetersOf } from "@/dogfight/ground/heights";
import { castShadows } from "@/dogfight/ground/shade";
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
    corners: Array.from({ length: accessors[0]!.count }, (_unused, corner) => ({
      x: read(corner, 0),
      y: read(corner, 1),
      z: read(corner, 2),
    })),
  };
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

describe("its tiles", () => {
  it("have their corners on the ground that is flown into", () => {
    let farthest = 0;

    for (const { content } of tiles) {
      const [path] = content.uri.split("?");
      const { name, corners } = readCorners(
        readFileSync(new URL(path!, folder)),
      );
      const { heights, cellMeters } = name === "near" ? near : far;
      const seen = new Set<number>();

      for (const { x, y, z } of corners) {
        const column = x / cellMeters + CELLS / 2;
        const at = (z / cellMeters + CELLS / 2) * CORNERS + column;

        // Its skirts come after, and hang from the same corners
        if (!seen.has(at)) {
          farthest = Math.max(farthest, Math.abs(y - heights[at]!));
        }
        seen.add(at);
      }
    }
    expect(farthest).toBeLessThan(0.001);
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
