import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Sphere,
  Vector3,
} from "three";
import {
  type BuildingCell,
  type BuildingNumbers,
  CELL_METERS,
} from "./buildingFile";

/** Where a corner is, up: in the ground, at the eaves, or on the ridge. */
export const FOOT = 0;
export const EAVES = 1;
export const RIDGE = 2;

type Corner = readonly [along: number, level: number, across: number];

/** One side of a house, and which way it looks. A roof's is worked out as it is drawn. */
type Side = { corners: readonly Corner[]; normal: Corner };

const wallAlong = (across: number): Side => ({
  corners: [
    [-across, FOOT, across],
    [across, FOOT, across],
    [across, EAVES, across],
    [-across, EAVES, across],
  ],
  normal: [0, 0, across],
});

const gable = (along: number): Side => ({
  corners: [
    [along, FOOT, along],
    [along, FOOT, -along],
    [along, EAVES, -along],
    [along, RIDGE, 0],
    [along, EAVES, along],
  ],
  normal: [along, 0, 0],
});

const roof = (across: number): Side => ({
  corners: [
    [-across, EAVES, across],
    [across, EAVES, across],
    [across, RIDGE, 0],
    [-across, RIDGE, 0],
  ],
  normal: [0, 1, across],
});

/** A house from -1 to 1 along and across, without a floor. */
const SIDES = [
  wallAlong(1),
  wallAlong(-1),
  gable(1),
  gable(-1),
  roof(1),
  roof(-1),
];

const positions = SIDES.flatMap(({ corners }) => corners.flat());
const normals = SIDES.flatMap(({ corners, normal }) =>
  corners.flatMap(() => normal),
);

/** Each side as a fan of triangles about its first corner. */
const order = SIDES.flatMap(({ corners }, side) => {
  const first = SIDES.slice(0, side).reduce(
    (count, before) => count + before.corners.length,
    0,
  );

  return corners
    .slice(2)
    .flatMap((_corner, at) => [first, first + at + 1, first + at + 2]);
});

/** The houses of a square: one house, drawn as many times. */
export const createBuildingShape = (
  { spots, sides, looks }: BuildingNumbers,
  { low, high }: Pick<BuildingCell, "low" | "high">,
): InstancedBufferGeometry => {
  const geometry = new InstancedBufferGeometry();
  const half = CELL_METERS / 2;

  // Its own each time: one that goes takes them with it
  geometry.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(positions), 3),
  );
  geometry.setAttribute(
    "normal",
    new BufferAttribute(new Float32Array(normals), 3),
  );
  geometry.setIndex(order);
  geometry.setAttribute("spot", new InstancedBufferAttribute(spots, 4, true));
  geometry.setAttribute("sides", new InstancedBufferAttribute(sides, 2, true));
  geometry.setAttribute("look", new InstancedBufferAttribute(looks, 4, true));
  geometry.instanceCount = spots.length / 4;
  geometry.boundingSphere = new Sphere(
    new Vector3(half, (low + high) / 2, half),
    Math.hypot(half, half, (high - low) / 2),
  );

  return geometry;
};
