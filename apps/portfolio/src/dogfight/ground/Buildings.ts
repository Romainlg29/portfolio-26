import { type Camera, Mesh, Object3D, Vector3 } from "three";
import {
  type BuildingCell,
  type BuildingNumbers,
  CELL_METERS,
  readBuildingIndex,
  readBuildings,
} from "./buildingFile";
import { BuildingMaterial } from "./BuildingMaterial";
import { createBuildingShape } from "./buildingShape";
import type { GroundShade } from "./GroundMaterial";

/** Before the ground, which they hide, and after the jet. */
const RENDER_ORDER = 0.35;
/** A square is fetched so long before it is in reach: some seconds of a fast jet. */
const AHEAD_METERS = 2000;
/** And let go of so much farther off, for a turn not to fetch it again. */
const KEPT_METERS = 3000;
/** Which are near enough is looked at again after so much of a way. */
const LOOKS_EVERY_METERS = 250;
const FETCHED_AT_ONCE = 4;

export type BuildingsOptions = {
  /** Of the list of the files, which are beside it */
  address: string;
  /** Farther than this there are none */
  reachMeters: number;
  /** How all of the island is lit */
  shade: GroundShade;
};

/** How far a square is from a place. */
export const distanceTo = (
  { west, north, high }: BuildingCell,
  { x, y, z }: Vector3,
): number =>
  Math.hypot(
    Math.max(west - x, 0, x - west - CELL_METERS),
    Math.max(y - high, 0),
    Math.max(north - z, 0, z - north - CELL_METERS),
  );

const fetchFile = async (
  address: string,
  signal: AbortSignal,
): Promise<Response> => {
  const answer = await fetch(address, { signal });

  if (!answer.ok) throw new Error(`${address} answers ${answer.status}`);

  return answer;
};

/** One building without a size, for the shader to be made before there are any. */
const NONE: BuildingNumbers = {
  spots: new Uint16Array(4),
  sides: new Uint16Array(2),
  looks: new Uint8Array(4),
};

/**
 * The buildings of Corsica, where the eye is near: a file and a draw for each
 * square of the land. Without them the land is as it was, so a file that does not
 * come is no failure of the fight.
 */
export class Buildings extends Object3D {
  protected readonly _reachMeters: number;
  protected readonly _material: BuildingMaterial;
  /** Never drawn: it is there for the shader to be made with the others */
  protected readonly _none: Mesh;
  protected readonly _stopped = new AbortController();
  protected readonly _shown = new Map<BuildingCell, Mesh>();
  protected readonly _asked = new Set<BuildingCell>();
  protected readonly _lookedFrom = new Vector3(Infinity, 0, 0);
  protected readonly _place = new Vector3();
  protected _coming = 0;
  protected _cells: readonly BuildingCell[] = [];

  constructor({ address, reachMeters, shade }: BuildingsOptions) {
    super();
    this.name = "Buildings";
    this._reachMeters = reachMeters;
    this._material = new BuildingMaterial(shade, reachMeters);
    this._none = this._build(NONE, { low: 0, high: 0 });
    this._none.visible = false;
    this.add(this._none);
    void this._begin(address);
  }

  /**
   * Has those be there that are near what the camera sees them from.
   * @param eye Where the middle of the picture's world is on the land
   * @hot
   */
  follow(eye: Vector3, camera: Camera): void {
    const place = this._place
      .setFromMatrixPosition(camera.matrixWorld)
      .add(eye);

    if (place.distanceTo(this._lookedFrom) < LOOKS_EVERY_METERS) return;

    this._lookedFrom.copy(place);
    this._letGo();
    this._fetchNear();
  }

  override dispose(): void {
    this._stopped.abort();
    for (const mesh of this._shown.values()) mesh.geometry.dispose();
    this._none.geometry.dispose();
    this._material.dispose();
  }

  protected async _begin(address: string): Promise<void> {
    try {
      const answer = await fetchFile(address, this._stopped.signal);

      this._cells = readBuildingIndex(await answer.json(), address);
      this._lookedFrom.setX(Infinity);
    } catch (error) {
      this._complain(error);
    }
  }

  protected _build(
    numbers: BuildingNumbers,
    cell: Pick<BuildingCell, "low" | "high">,
  ): Mesh {
    const mesh = new Mesh(createBuildingShape(numbers, cell), this._material);

    mesh.renderOrder = RENDER_ORDER;

    return mesh;
  }

  protected _letGo(): void {
    const farthest = this._reachMeters + AHEAD_METERS + KEPT_METERS;

    for (const [cell, mesh] of this._shown) {
      if (distanceTo(cell, this._lookedFrom) < farthest) continue;

      this._shown.delete(cell);
      this._asked.delete(cell);
      this.remove(mesh);
      mesh.geometry.dispose();
    }
  }

  /** Asks for the nearest that are not there yet, a few at a time. */
  protected _fetchNear(): void {
    const farthest = this._reachMeters + AHEAD_METERS;
    const wanted = this._cells
      .filter((cell) => !this._asked.has(cell))
      .map((cell) => ({ cell, meters: distanceTo(cell, this._lookedFrom) }))
      .filter(({ meters }) => meters < farthest)
      .toSorted((one, other) => one.meters - other.meters);

    for (const { cell } of wanted.slice(0, FETCHED_AT_ONCE - this._coming)) {
      void this._fetch(cell);
    }
  }

  protected async _fetch(cell: BuildingCell): Promise<void> {
    this._asked.add(cell);
    this._coming += 1;

    try {
      const answer = await fetchFile(cell.address, this._stopped.signal);
      const numbers = readBuildings(await answer.arrayBuffer(), cell.count);

      // It may have come just after the fight was left
      if (this._stopped.signal.aborted) return;

      const mesh = this._build(numbers, cell);

      mesh.position.set(cell.west, 0, cell.north);
      this._shown.set(cell, mesh);
      this.add(mesh);
    } catch (error) {
      // It stays asked for: what failed once would fail again in every frame
      this._complain(error);
    }
    this._coming -= 1;
    if (!this._stopped.signal.aborted) this._fetchNear();
  }

  protected _complain(error: unknown): void {
    if (this._stopped.signal.aborted) return;

    console.warn("Some buildings did not load.", error);
  }
}
