import { type PerspectiveCamera, Vector3 } from "three";
import type { Who } from "../combat/seats";
import { jetOf } from "../combat/ShownFight";
import type { FlightReplay, Overlay } from "./FlightReplay";

const METERS_A_KILOMETER = 1000;
/** Nearer than this, what it names is seen by itself. */
const LEAST_METERS = 100;

/** Over a mark that is higher in the picture, a name is under the controls. */
const TOP_PIXELS = 110;

export type LabelName = Who | number;

/** What there is to name in a frame. */
export type Labelled = Pick<
  FlightReplay,
  "own" | "foe" | "missiles" | "subject" | "trackedMissile" | "rigAngle"
>;

const seen = new Vector3();

/** Where what goes by a name is, or null while there is nothing to name. */
const placeOfNamed = (name: LabelName, labelled: Labelled): Vector3 | null => {
  if (typeof name !== "number") {
    const { isSeen, position } = jetOf(labelled, name);

    return isSeen ? position : null;
  }

  // The camera is on that one, which is named with the controls
  if (name === labelled.trackedMissile) return null;

  return labelled.missiles.get(name)?.follower.position ?? null;
};

const describeRange = (meters: number): string =>
  `${(meters / METERS_A_KILOMETER).toFixed(1)} km`;

/**
 * Has a name go along with each jet and missile in the picture, and says how far
 * it is from the one that is followed. React makes them, and this moves them.
 */
export class FilmLabels implements Overlay {
  protected readonly _labels = new Map<LabelName, HTMLElement>();

  /** Moves an element from now on, or no more. A missile's name is its number. */
  keep(name: LabelName, element: HTMLElement | null): void {
    if (element) this._labels.set(name, element);
    else this._labels.delete(name);
  }

  show(camera: PerspectiveCamera, labelled: Labelled): void {
    if (this._labels.size === 0) return;

    for (const name of this._labels.keys()) {
      this._show(name, placeOfNamed(name, labelled), { camera, labelled });
    }
  }

  protected _show(
    name: LabelName,
    position: Vector3 | null,
    { camera, labelled }: { camera: PerspectiveCamera; labelled: Labelled },
  ): void {
    const label = this._labels.get(name);

    if (!label) return;

    const { own, subject, rigAngle } = labelled;
    const meters = position?.distanceTo(subject.position) ?? 0;
    // From high above, even the one that is followed is only a point
    const isNamed =
      position !== null && (meters >= LEAST_METERS || rigAngle === "above");

    seen.copy(position ?? own.position).sub(own.position);
    seen.applyMatrix4(camera.matrixWorldInverse);
    label.hidden = !isNamed || seen.z >= 0;
    if (label.hidden) return;

    seen.applyMatrix4(camera.projectionMatrix);

    const x = ((seen.x + 1) / 2) * innerWidth;
    const y = ((1 - seen.y) / 2) * innerHeight;
    const range = meters < LEAST_METERS ? "" : describeRange(meters);

    label.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    const side = y < TOP_PIXELS ? "under" : "over";

    if (label.dataset.side !== side) label.dataset.side = side;
    if (label.dataset.range !== range) label.dataset.range = range;
  }
}
