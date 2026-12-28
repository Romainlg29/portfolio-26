import * as z from "zod/mini";

/** A side of the square that each file is of. `tools/ground/ground/buildings.py` has the same. */
export const CELL_METERS = 3200;
/** What heights and sides are counted in, there too. */
export const STEP_METERS = 0.1;

/** What the list of the files says. */
const index = z.object({
  /** Column, row, how many, the lowest ground, the highest roof, and the version */
  cells: z.array(
    z.tuple([
      z.number(),
      z.number(),
      z.number(),
      z.number(),
      z.number(),
      z.string(),
    ]),
  ),
});

/** One square of the land with buildings on it, by metres about the middle. */
export type BuildingCell = {
  /** Its file */
  address: string;
  west: number;
  north: number;
  count: number;
  /** Metres over the sea */
  low: number;
  high: number;
};

/** The numbers of each building, as the graphics card takes them. */
export type BuildingNumbers = {
  /** Where in its square, its ground and its eaves */
  spots: Uint16Array;
  /** How long and how wide */
  sides: Uint16Array;
  /** How it is turned, how high its roof is, how it looks, and a number of its own */
  looks: Uint8Array;
};

const BYTES = 16;

/** Reads the list of the files. They are beside it. */
export const readBuildingIndex = (
  data: unknown,
  address: string,
): readonly BuildingCell[] => {
  const { cells } = z.parse(index, data);
  const folder = address.slice(0, address.lastIndexOf("/") + 1);

  return cells.map(([column, row, count, low, high, version]) => ({
    address: `${folder}${column}_${row}.bin?v=${version}`,
    west: column * CELL_METERS,
    north: row * CELL_METERS,
    count,
    low,
    high,
  }));
};

/** Splits a file into its three lists, without a copy. */
export const readBuildings = (
  file: ArrayBuffer,
  count: number,
): BuildingNumbers => {
  if (file.byteLength !== count * BYTES) {
    throw new Error(`${file.byteLength} bytes are not ${count} buildings`);
  }

  return {
    spots: new Uint16Array(file, 0, count * 4),
    sides: new Uint16Array(file, count * 8, count * 2),
    looks: new Uint8Array(file, count * 12, count * 4),
  };
};
