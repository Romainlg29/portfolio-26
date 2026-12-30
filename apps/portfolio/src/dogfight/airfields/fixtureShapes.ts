import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Matrix4,
  Shape,
  ExtrudeGeometry,
  SphereGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAST_METERS } from "./places";

const WHITE = 0xe4_e6_e6;
const GLASS = 0x1b_26_2c;
const CONCRETE = 0xc3_bd_b0;
const STEEL = 0x8b_90_92;
const RED = 0xb3_1d_16;
const YELLOW = 0xd7_9a_12;
const RUBBER = 0x17_17_18;
/** Under the wings and on the tails of each, in turn. */
const LIVERIES = [0x1c_3f_7a, 0xb0_2a_22, 0x2a_6d_62] as const;
/** After so many airliners they look the same again. */
export const LIVERY_COUNT = LIVERIES.length;

/** A piece in its colour. Nose along -z and up along y, as every jet of the page. */
const piece = (
  geometry: BufferGeometry,
  color: number,
  [x, y, z]: readonly [number, number, number],
): BufferGeometry => {
  const made = geometry.index ? geometry.toNonIndexed() : geometry;
  const parts = new Color(color).toArray();
  const colors = new Float32Array(made.getAttribute("position").count * 3);

  for (let at = 0; at < colors.length; at += 3) colors.set(parts, at);

  made.translate(x, y, z);
  made.setAttribute("color", new BufferAttribute(colors, 3));
  made.deleteAttribute("uv");

  return made;
};

const merge = (pieces: BufferGeometry[]): BufferGeometry => {
  const merged = mergeGeometries(pieces);

  for (const made of pieces) made.dispose();

  return merged;
};

const cylinder = (
  top: number,
  bottom: number,
  height: number,
  sides = 12,
): BufferGeometry => new CylinderGeometry(top, bottom, height, sides);

/** Lies along the nose. */
const tube = (
  front: number,
  back: number,
  long: number,
  sides = 14,
): BufferGeometry =>
  cylinder(back, front, long, sides).applyMatrix4(
    new Matrix4().makeRotationX(Math.PI / 2),
  );

/** A wing or a fin: its outline from above, right and back, and how thick it is. */
const blade = (
  outline: readonly (readonly [number, number])[],
  thick: number,
): BufferGeometry => {
  const shape = new Shape();

  for (const [index, [x, z]] of outline.entries()) {
    if (index === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  }

  return new ExtrudeGeometry(shape, {
    depth: thick,
    bevelEnabled: false,
  }).applyMatrix4(new Matrix4().makeRotationX(Math.PI / 2));
};

const mirrored = (
  outline: readonly (readonly [number, number])[],
): readonly (readonly [number, number])[] =>
  outline.map(([x, z]) => [-x, z] as const).toReversed();

const WING = [
  [1.5, -4],
  [17, 5.4],
  [17, 7],
  [1.5, 3.4],
] as const;
const TAIL_WING = [
  [0.6, 13],
  [6.2, 16.6],
  [6.2, 17.8],
  [0.6, 16.6],
] as const;
/** Seen from the side: up, and back. */
const FIN = [
  [1.4, 11.5],
  [7.6, 16.8],
  [7.6, 18.6],
  [1.4, 17.2],
] as const;

/** An airliner of 37 m, as they fly to the island: many times as large as the jet. */
export const createAirliner = (index: number): BufferGeometry => {
  const livery = LIVERIES[index % LIVERIES.length]!;
  const over = 3.6;
  const fin = blade(FIN, 0.3).applyMatrix4(
    new Matrix4().makeRotationZ(Math.PI / 2),
  );
  const sides = [-1, 1].flatMap((side) => [
    piece(tube(0.95, 0.8, 3.6), livery, [side * 5.7, 1.9, -3.2]),
    piece(tube(0.75, 0.75, 0.1), RUBBER, [side * 5.7, 1.9, -5.03]),
    piece(cylinder(0.55, 0.55, 0.5), RUBBER, [side * 3.8, 0.55, 2]),
    piece(cylinder(0.14, 0.14, 2.2), STEEL, [side * 3.8, 1.6, 2]),
    piece(new BoxGeometry(0.03, 0.42, 25), GLASS, [
      side * 1.97,
      over + 0.5,
      -2,
    ]),
  ]);

  return merge([
    piece(tube(2, 2, 25), WHITE, [0, over, -2]),
    piece(tube(2, 0.45, 10), WHITE, [0, over, 15.5]),
    piece(new SphereGeometry(2, 14, 8).scale(1, 1, 1.9), WHITE, [
      0,
      over,
      -14.5,
    ]),
    piece(new BoxGeometry(2.3, 0.6, 1.1), GLASS, [0, over + 0.95, -16.5]),
    piece(blade(WING, 0.45), WHITE, [0, over - 0.9, 0]),
    piece(blade(mirrored(WING), 0.45), WHITE, [0, over - 0.9, 0]),
    piece(blade(TAIL_WING, 0.25), WHITE, [0, over + 0.8, 0]),
    piece(blade(mirrored(TAIL_WING), 0.25), WHITE, [0, over + 0.8, 0]),
    piece(fin, livery, [0.15, over, 0]),
    piece(cylinder(0.4, 0.4, 0.4), RUBBER, [0, 0.4, -12.5]),
    piece(cylinder(0.12, 0.12, 2), STEEL, [0, 1.4, -12.5]),
    ...sides,
  ]);
};

/** Fills it up, from beside its wing. */
export const createFuelTruck = (): BufferGeometry =>
  merge([
    piece(new BoxGeometry(2.4, 0.4, 9), STEEL, [0, 0.9, 0]),
    piece(tube(1.15, 1.15, 6.2), WHITE, [0, 2.2, 1.2]),
    piece(new BoxGeometry(2.4, 1.9, 1.9), YELLOW, [0, 2, -3.4]),
    piece(new BoxGeometry(2.2, 0.8, 0.1), GLASS, [0, 2.4, -4.38]),
    ...[-3.2, 1.6, 3.2].map((z) =>
      piece(new BoxGeometry(2.5, 0.95, 0.95), RUBBER, [0, 0.48, z]),
    ),
  ]);

/** @param height Up to the roof of the room that they look out of */
export const createTower = (height: number): BufferGeometry => {
  const room = height - 4;

  return merge([
    piece(cylinder(2.6, 3.1, room), CONCRETE, [0, room / 2, 0]),
    piece(cylinder(5, 3.2, 1.2), CONCRETE, [0, room - 0.4, 0]),
    piece(cylinder(5.2, 4.4, 3), GLASS, [0, room + 1.7, 0]),
    piece(cylinder(5.5, 5.6, 0.6), WHITE, [0, room + 3.5, 0]),
    piece(cylinder(0.06, 0.1, 6, 6), RED, [1.4, room + 6.6, 0]),
    piece(cylinder(0.7, 0.7, 1.1), WHITE, [-1.4, room + 4.3, 0]),
  ]);
};

export const createMast = (): BufferGeometry =>
  merge([
    piece(cylinder(0.12, 0.26, MAST_METERS, 8), STEEL, [0, MAST_METERS / 2, 0]),
    piece(new BoxGeometry(3, 0.7, 0.4), STEEL, [0, MAST_METERS, 0]),
  ]);

/** Tells who waits before a runway that it is one. */
export const createSign = (): BufferGeometry =>
  merge([
    piece(new BoxGeometry(2.6, 0.9, 0.3), RED, [0, 0.85, 0]),
    piece(new BoxGeometry(1.7, 0.34, 0.34), WHITE, [0, 0.85, 0]),
    piece(new BoxGeometry(2.2, 0.4, 0.12), STEEL, [0, 0.2, 0]),
  ]);

export const SOCK_METERS = 6;

export const createSockPole = (): BufferGeometry =>
  merge([
    piece(cylinder(0.07, 0.11, SOCK_METERS, 8), WHITE, [0, SOCK_METERS / 2, 0]),
    piece(cylinder(1.6, 1.6, 0.06, 20), CONCRETE, [0, 0.03, 0]),
  ]);

/** The sock alone, from its pole along -z, red and white. */
export const createSock = (): BufferGeometry =>
  merge(
    Array.from({ length: 5 }, (_none, index) => {
      const [wide, narrow] = [0.5 - index * 0.055, 0.445 - index * 0.055];

      return piece(tube(narrow, wide, 0.8), index % 2 === 0 ? RED : WHITE, [
        0,
        0,
        -0.5 - index * 0.8,
      ]);
    }),
  );
