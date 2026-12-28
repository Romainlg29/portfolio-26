import { type PerspectiveCamera, Vector3 } from "three";
import { SEATS, type Who } from "../combat/seats";
import { jetOf } from "../combat/ShownFight";
import type { FlightReplay, Overlay } from "./FlightReplay";

/** More are seldom in the air at once. */
export const MISSILE_LABELS = 4;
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

const describeRange = (meters: number): string =>
  `${(meters / METERS_A_KILOMETER).toFixed(1)} km`;

/**
 * Has a name go along with each jet and missile in the picture, and says how far
 * it is from the one that is followed. React makes them, and this moves them.
 */
export class FilmLabels implements Overlay {
  protected readonly _labels = new Map<LabelName, HTMLElement>();
  protected readonly _missiles: (number | null)[] = Array.from(
    { length: MISSILE_LABELS },
    () => null,
  );

  /** Moves an element from now on, or no more. A number is a missile's label. */
  keep(name: LabelName, element: HTMLElement | null): void {
    if (element) this._labels.set(name, element);
    else this._labels.delete(name);
  }

  /** The missile that a label is on. */
  missileOf(label: number): number | null {
    return this._missiles[label] ?? null;
  }

  show(camera: PerspectiveCamera, labelled: Labelled): void {
    if (this._labels.size === 0) return;

    const { missiles, trackedMissile } = labelled;

    for (const who of SEATS) {
      const { isSeen, position } = jetOf(labelled, who);

      this._show(who, isSeen ? position : null, { camera, labelled });
    }

    const others = [...missiles.keys()].filter((id) => id !== trackedMissile);

    for (let label = 0; label < MISSILE_LABELS; label += 1) {
      const id = others[label] ?? null;
      const missile = id === null ? undefined : missiles.get(id);

      this._missiles[label] = id;
      this._show(label, missile?.follower.position ?? null, {
        camera,
        labelled,
      });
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
