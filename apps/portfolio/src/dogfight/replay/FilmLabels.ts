import { type PerspectiveCamera, Vector3 } from "three";
import type { ShownFight } from "../combat/ShownFight";
import type { Subject } from "./ReplayCamera";

/** More are seldom in the air at once. */
export const MISSILE_LABELS = 4;
const METERS_A_KILOMETER = 1000;
/** Nearer than this, what it names is seen by itself. */
const LEAST_METERS = 100;

export type LabelName = "own" | "foe" | number;

/** What there is to name in a frame. */
export type Labelled = ShownFight & {
  /** What the camera is on: it needs no name */
  readonly subject: Subject;
  readonly trackedMissile: number | null;
};

const seen = new Vector3();

const describeRange = (meters: number): string =>
  `${(meters / METERS_A_KILOMETER).toFixed(1)} km`;

/**
 * Has a name go along with each jet and missile in the picture, and says how far
 * it is from the one that is followed. React makes them, and this moves them.
 */
export class FilmLabels {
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

  place(camera: PerspectiveCamera, labelled: Labelled): void {
    if (this._labels.size === 0) return;

    const { own, foe, missiles, subject, trackedMissile } = labelled;
    const middle = own.position;

    this._show("own", own.isSeen ? own.position : null, {
      camera,
      middle,
      subject,
    });
    this._show("foe", foe.isSeen ? foe.position : null, {
      camera,
      middle,
      subject,
    });

    const others = [...missiles.keys()].filter((id) => id !== trackedMissile);

    for (let label = 0; label < MISSILE_LABELS; label += 1) {
      const id = others[label] ?? null;
      const missile = id === null ? undefined : missiles.get(id);

      this._missiles[label] = id;
      this._show(label, missile?.follower.position ?? null, {
        camera,
        middle,
        subject,
      });
    }
  }

  protected _show(
    name: LabelName,
    position: Vector3 | null,
    {
      camera,
      middle,
      subject,
    }: { camera: PerspectiveCamera; middle: Vector3; subject: Subject },
  ): void {
    const label = this._labels.get(name);

    if (!label) return;

    const meters = position?.distanceTo(subject.position) ?? 0;

    seen.copy(position ?? middle).sub(middle);
    seen.applyMatrix4(camera.matrixWorldInverse);
    label.hidden = meters < LEAST_METERS || seen.z >= 0;
    if (label.hidden) return;

    seen.applyMatrix4(camera.projectionMatrix);

    const x = ((seen.x + 1) / 2) * innerWidth;
    const y = ((1 - seen.y) / 2) * innerHeight;
    const range = describeRange(meters);

    label.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
    if (label.dataset.range !== range) label.dataset.range = range;
  }
}
