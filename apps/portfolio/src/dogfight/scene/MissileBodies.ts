import { Matrix4, Quaternion, Vector3 } from "three";
import type { ShownFight, ShownMissile } from "../combat/ShownFight";
import { StoreBatch } from "./StoreBatch";
import type { StoreShapes } from "./storeShapes";

type Kind = ShownMissile["kind"];

/** More than two jets can launch before the first are spent. */
export const MOST_MISSILES = 12;

/** From its middle to its nozzle, and the nozzle's radius, as in `stores.glb`. */
export const MISSILES: Readonly<
  Record<Kind, { tailMeters: number; nozzleMeters: number }>
> = {
  aam_long_range: { tailMeters: 1.42, nozzleMeters: 0.078 },
  aam_short_range: { tailMeters: 1.13, nozzleMeters: 0.06 },
};

const NOSE = new Vector3(0, 0, -1);
const ONE = new Vector3(1, 1, 1);
const along = new Vector3();
const place = new Vector3();
const attitude = new Quaternion();
const matrix = new Matrix4();

/** From where a missile hangs by to its own middle. */
const middleOf = (shapes: StoreShapes, kind: Kind): Matrix4 => {
  const shape = shapes.get(kind);

  shape?.computeBoundingBox();

  const middle = shape?.boundingBox?.getCenter(new Vector3()) ?? new Vector3();

  return new Matrix4().makeTranslation(0, -middle.y, 0);
};

/** The missiles in the air: the same that hang in the hangar. */
export class MissileBodies extends StoreBatch {
  protected readonly _middles: Readonly<Record<Kind, Matrix4>>;

  constructor(shapes: StoreShapes) {
    super(
      shapes,
      new Map([
        ["aam_long_range", MOST_MISSILES],
        ["aam_short_range", MOST_MISSILES],
      ]),
    );
    this._middles = {
      aam_long_range: middleOf(shapes, "aam_long_range"),
      aam_short_range: middleOf(shapes, "aam_short_range"),
    };
  }

  /** @hot */
  follow({ missiles, own }: ShownFight): void {
    this.empty();
    for (const { follower, kind } of missiles.values()) {
      along.copy(follower.velocity).normalize();
      attitude.setFromUnitVectors(NOSE, along);
      place.subVectors(follower.position, own.position);
      matrix.compose(place, attitude, ONE).multiply(this._middles[kind]);
      this.put(kind, matrix);
    }
  }
}
