import {
  BufferAttribute,
  BufferGeometry,
  Mesh,
  Object3D,
  type Texture,
  type Vector3,
} from "three";
import { SUN_DIRECTION } from "../scene/air";
import { GroundMaterial } from "./GroundMaterial";
import {
  CELLS,
  CORNERS,
  type GroundHeights,
  type HeightSquare,
  halfMetersOf,
} from "./heights";
import { createRockTexture } from "./rockTexture";
import { castShadows, createShadeTexture } from "./shade";
import { type IsWanted, KEPT, triangulate } from "./triangulate";

/** Pictures of the two squares from space. */
export type GroundPictures = { near: Texture; far: Texture };

/** Metres that the drawn ground may be off the one that is flown into. */
export type GroundFineness = { near: number; far: number };

/** Below the sea, which hides it. */
const isSunk = (heights: Float32Array, corners: readonly number[]): boolean =>
  corners.every((corner) => heights[corner]! <= 0);

const createGeometry = (
  { heights, cellMeters }: HeightSquare,
  errors: Float32Array,
  mostMetersOff: number,
  isWanted: IsWanted,
): BufferGeometry => {
  const { corners: used, indices } = triangulate(
    heights,
    errors,
    mostMetersOff,
    (...corners) => !isSunk(heights, corners) && isWanted(...corners),
  );
  const positions = new Float32Array(used.length * 3);

  for (const [index, corner] of used.entries()) {
    const column = corner % CORNERS;
    const row = (corner - column) / CORNERS;

    positions[index * 3] = (column - CELLS / 2) * cellMeters;
    positions[index * 3 + 1] = heights[corner]!;
    positions[index * 3 + 2] = (row - CELLS / 2) * cellMeters;
  }

  const geometry = new BufferGeometry();

  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(indices, 1));

  return geometry;
};

/**
 * The two squares, joined without a gap: along the edge of the near one both
 * have just the corners of the far one, between which the heights are straight.
 */
const createGeometries = (
  { near, far }: GroundHeights,
  fineness: GroundFineness,
): [BufferGeometry, BufferGeometry] => {
  const hole = halfMetersOf(near) / far.cellMeters;
  const first = CELLS / 2 - hole;
  const last = CELLS / 2 + hole;
  const finer = far.cellMeters / near.cellMeters;
  const nearErrors = new Float32Array(near.heights.length);
  const farErrors = new Float32Array(far.heights.length);

  for (let along = 0; along <= CELLS; along += finer) {
    for (const edge of [0, CELLS]) {
      nearErrors[edge * CORNERS + along] = KEPT;
      nearErrors[along * CORNERS + edge] = KEPT;
    }
  }
  for (let along = first; along <= last; along += 1) {
    for (const edge of [first, last]) {
      farErrors[edge * CORNERS + along] = KEPT;
      farErrors[along * CORNERS + edge] = KEPT;
    }
  }

  const isInHole = (corners: readonly number[]): boolean => {
    const isBetween = (sum: number): boolean =>
      sum > first * corners.length && sum < last * corners.length;
    let columns = 0;
    let rows = 0;

    for (const corner of corners) {
      columns += corner % CORNERS;
      rows += Math.floor(corner / CORNERS);
    }

    return isBetween(columns) && isBetween(rows);
  };

  return [
    createGeometry(near, nearErrors, fineness.near, () => true),
    createGeometry(
      far,
      farErrors,
      fineness.far,
      (...corners) => !isInHole(corners),
    ),
  ];
};

/** The land of the Gulf of Porto. It goes by under the eye, as the sea does. */
export class Ground extends Object3D {
  /** Which way the arena's ground leans and how it is lit, and where its coast is */
  readonly shade: Texture;
  protected readonly _meshes: Mesh<BufferGeometry, GroundMaterial>[];
  protected readonly _textures: Texture[];

  constructor(
    heights: GroundHeights,
    pictures: GroundPictures,
    fineness: GroundFineness,
  ) {
    super();

    const { near, far } = heights;
    const farShadow = castShadows(far, SUN_DIRECTION, null);
    const nearShadow = castShadows(near, SUN_DIRECTION, farShadow);
    const farShade = createShadeTexture(farShadow);
    const rock = createRockTexture();
    const [nearGeometry, farGeometry] = createGeometries(heights, fineness);

    this.shade = createShadeTexture(nearShadow);
    this._textures = [this.shade, farShade, rock];
    this._meshes = [
      new Mesh(
        nearGeometry,
        new GroundMaterial(near, {
          color: pictures.near,
          shade: this.shade,
          rock,
        }),
      ),
      new Mesh(
        farGeometry,
        new GroundMaterial(far, { color: pictures.far, shade: farShade, rock }),
      ),
    ];

    for (const mesh of this._meshes) {
      mesh.frustumCulled = false;
      // After the jet that hides it, and before the sea that it hides
      mesh.renderOrder = 0.4;
      this.add(mesh);
    }
  }

  /** @hot */
  follow(eye: Vector3): void {
    this.position.copy(eye).negate();
  }

  override dispose(): void {
    for (const { geometry, material } of this._meshes) {
      geometry.dispose();
      material.dispose();
    }
    for (const texture of this._textures) texture.dispose();
  }
}
