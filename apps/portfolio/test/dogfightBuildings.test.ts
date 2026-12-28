import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { drawsBuildings } from "@/dogfight/drawsBuildings";
import { Rules } from "@/dogfight/flight/Rules";
import {
  type BuildingCell,
  CELL_METERS,
  readBuildingIndex,
  readBuildings,
  STEP_METERS,
} from "@/dogfight/ground/buildingFile";
import { distanceTo } from "@/dogfight/ground/Buildings";
import { createBuildingShape } from "@/dogfight/ground/buildingShape";

const folder = new URL("../public/tiles/buildings/", import.meta.url);
const cells = readBuildingIndex(
  JSON.parse(readFileSync(new URL("index.json", folder), "utf8")),
  "/tiles/buildings/index.json?v=1",
);

const nameOf = ({ address }: BuildingCell): string =>
  address.slice(address.lastIndexOf("/") + 1, address.indexOf("?"));

const readCell = (cell: BuildingCell) => {
  const file = readFileSync(new URL(nameOf(cell), folder));

  return readBuildings(new Uint8Array(file).buffer, cell.count);
};

/** Metres about the middle, of all the buildings of a square. */
const placesIn = (cell: BuildingCell) => {
  const { spots } = readCell(cell);

  return Array.from({ length: cell.count }, (_unused, at) => ({
    x: cell.west + (spots[at * 4]! / 65_535) * CELL_METERS,
    z: cell.north + (spots[at * 4 + 1]! / 65_535) * CELL_METERS,
    ground: spots[at * 4 + 2]! * STEP_METERS,
  }));
};

describe("the buildings' files", () => {
  it("are all in their list, with the version of what is in them", () => {
    const names = readdirSync(folder).filter((name) => name.endsWith(".bin"));

    expect(cells.map((cell) => nameOf(cell)).toSorted()).toEqual(
      names.toSorted(),
    );
    for (const cell of cells) {
      const file = readFileSync(new URL(nameOf(cell), folder));
      const version = createHash("sha256").update(file).digest("hex");

      expect(cell.address).toBe(
        `/tiles/buildings/${nameOf(cell)}?v=${version.slice(0, 8)}`,
      );
    }
  });

  it("are refused when they hold another number of buildings", () => {
    expect(() => readBuildings(new ArrayBuffer(32), 3)).toThrow(
      "32 bytes are not 3 buildings",
    );
  });

  it("have the buildings stand on the ground that is flown into", () => {
    const rules = new Rules(
      new WebAssembly.Instance(
        new WebAssembly.Module(
          readFileSync(
            new URL("../src/dogfight/flight/rules.wasm", import.meta.url),
          ),
        ),
      ),
    );
    const off = cells
      .flatMap((cell) => placesIn(cell))
      .map(({ x, z, ground }) => Math.abs(rules.groundHeight(x, z) - ground))
      .toSorted((one, other) => one - other);

    // The tiles' triangles are near the heights and not on them
    expect(off[Math.floor(off.length * 0.5)]).toBeLessThan(2);
    expect(off[Math.floor(off.length * 0.99)]).toBeLessThan(8);
  });

  it("have a town where there is one", () => {
    const bastia = new Vector3(64_526, 0, -47_457);
    const count = cells
      .flatMap((cell) => placesIn(cell))
      .filter(
        ({ x, z }) => Math.hypot(x - bastia.x, z - bastia.z) < 2000,
      ).length;

    expect(count).toBeGreaterThan(1500);
  });
});

describe("a square of buildings", () => {
  const cell: BuildingCell = {
    address: "",
    west: 3200,
    north: -3200,
    count: 1,
    low: 0,
    high: 100,
  };

  it("is as far as its nearest side, and no distance from inside", () => {
    expect(distanceTo(cell, new Vector3(4000, 50, -1000))).toBe(0);
    expect(distanceTo(cell, new Vector3(200, 50, -1000))).toBe(3000);
    expect(distanceTo(cell, new Vector3(4000, 50, 4000))).toBe(4000);
    expect(distanceTo(cell, new Vector3(4000, 5100, -1000))).toBe(5000);
  });

  it("is drawn from outside only: every side turns its face out", () => {
    const shape = createBuildingShape(
      {
        spots: new Uint16Array(4),
        sides: new Uint16Array(2),
        looks: new Uint8Array(4),
      },
      cell,
    );
    const { position } = shape.attributes;
    const order = shape.getIndex()!;
    const middle = new Vector3(0, 0.8, 0);
    const [first, second, third] = [
      new Vector3(),
      new Vector3(),
      new Vector3(),
    ];

    for (let at = 0; at < order.count; at += 3) {
      first.fromBufferAttribute(position!, order.getX(at));
      second.fromBufferAttribute(position!, order.getX(at + 1));
      third.fromBufferAttribute(position!, order.getX(at + 2));

      const out = first.clone().sub(middle);
      const face = second.sub(first).cross(third.sub(first));

      expect(face.dot(out)).toBeGreaterThan(0);
    }
  });
});

describe("a headset", () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["OculusBrowser", "", false],
    ["OculusBrowser", "?buildings", true],
    ["Chrome", "", true],
  ])("%s at the address %s", (userAgent, search, isDrawn) => {
    vi.stubGlobal("navigator", { userAgent, xr: {} });
    vi.stubGlobal("location", { href: `https://a.test/dogfight/${search}` });
    expect(drawsBuildings()).toBe(isDrawn);
  });
});
