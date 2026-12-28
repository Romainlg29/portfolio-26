import {
  BoxGeometry,
  type BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  type MeshStandardMaterial,
  Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { stationsOf } from "./hardpoints";

/** How dark the pylon's own points are tinted, for a rack to be as dark. */
const TINT = [0.17, 0.18, 0.19] as const;
/** Of the pylon's texture, for its grain to be as large. */
const REPEATS_PER_METER = 2;

/** The beam under the pylon, which also holds the store below it, in metres. */
const BEAM = { width: 0.1, length: 1.35, aft: 0.03 } as const;
const ARM = { height: 0.05, length: 0.14, at: [-0.26, 0.26] } as const;
/** On top of each store at the side. */
const RAIL = { width: 0.045, height: 0.04, length: 0.95 } as const;
/** How much of a bar each of its slanted ends is. */
const TAPER = 0.12;

type Bar = {
  width: number;
  height: number;
  length: number;
  x: number;
  /** Of its upper side */
  top: number;
  z: number;
};

/** A bar with slanted ends, its upper side straight. */
const createBar = (
  { width, height, length, x, top, z }: Bar,
  taper: number,
): BufferGeometry => {
  const box = new BoxGeometry(width, height, length, 1, 1, taper > 0 ? 3 : 1);
  const points = box.attributes.position!;

  for (let i = 0; i < points.count; i += 1) {
    const along = points.getZ(i) / length;
    const isEnd = Math.abs(along) > 0.4;
    const isLow = points.getY(i) < 0;

    points.setXYZ(
      i,
      points.getX(i) * (isEnd && taper > 0 ? 0.5 : 1) + x,
      isLow && isEnd && taper > 0
        ? top - height / 2
        : top - (isLow ? height : 0),
      (isEnd ? along : Math.sign(along) * (0.5 - taper)) * length + z,
    );
  }

  // Each side is flat, and shaded so
  const bar = box.toNonIndexed();

  bar.computeVertexNormals();

  return bar;
};

/** Lays the pylon's texture on it by size, from the side each point faces. */
const paint = (geometry: BufferGeometry): void => {
  const { position, normal } = geometry.attributes;
  const uvs: number[] = [];
  const tints: number[] = [];

  for (let i = 0; i < position!.count; i += 1) {
    const isSide = Math.abs(normal!.getX(i)) > 0.7;
    const across = isSide ? position!.getY(i) : position!.getX(i);

    uvs.push(across * REPEATS_PER_METER, position!.getZ(i) * REPEATS_PER_METER);
    tints.push(...TINT);
  }
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(tints, 3));
};

/**
 * What holds two or three stores under a pylon: a beam, two arms across it and
 * a rail on each store at the side. `stores.glb` has none. Its origin is where
 * the pylon would hold a single store, and it is painted as the pylon is.
 */
export const createRack = (
  count: number,
  finish: MeshStandardMaterial,
): Object3D => {
  const stations = stationsOf(count);
  const sides = stations.filter(([x]) => x !== 0);
  const below = stations.find(([x]) => x === 0);
  const [reach, railBottom] = [
    Math.max(...sides.map(([x]) => x)),
    Math.max(...sides.map(([, y]) => y)),
  ];
  const beam = createBar(
    {
      ...BEAM,
      height: -(below?.[1] ?? railBottom - 0.015),
      x: 0,
      top: 0,
      z: BEAM.aft,
    },
    TAPER,
  );
  const arms = ARM.at.map((z) =>
    createBar(
      { ...ARM, width: reach * 2 + RAIL.width, x: 0, top: -0.004, z },
      0,
    ),
  );
  const rails = sides.map(([x]) =>
    createBar({ ...RAIL, x, top: railBottom + RAIL.height, z: 0 }, TAPER),
  );
  const geometry = mergeGeometries([beam, ...arms, ...rails]);
  const rack = new Object3D();

  paint(geometry);
  rack.add(new Mesh(geometry, finish));

  return rack;
};
