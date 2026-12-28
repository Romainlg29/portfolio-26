import type { Who } from "../combat/seats";
import { jetOf } from "../combat/ShownFight";
import type { FlightReplay, Overlay } from "./FlightReplay";

/** As the helmet has them. */
const KNOTS = 1.943_84;
const FEET = 3.280_84;
const FEET_STEP = 10;
const METERS_A_KILOMETER = 1000;
/** So often are they written: faster, nobody can read them. */
const WRITES_EVERY_MILLISECONDS = 100;
const FULL_HEALTH = 100;

export const NUMBERS = ["speed", "height", "load", "range"] as const;

export type NumberName = (typeof NUMBERS)[number];

/** Of whom, and what of them: all of one jet's are by its seat. */
export type NumberKey = `${Who | "missile"}-${NumberName | "health"}`;

const thousands = new Intl.NumberFormat("en-GB");

/**
 * Writes how fast, how high and how hard each jet flies into the elements that
 * React made for it, without React having to draw them anew.
 */
export class FilmNumbers implements Overlay {
  protected readonly _elements = new Map<NumberKey, HTMLElement>();
  protected _writtenAt = -Infinity;

  keep(key: NumberKey, element: HTMLElement | null): void {
    // A new one has nothing in it yet
    this._writtenAt = -Infinity;
    if (element) this._elements.set(key, element);
    else this._elements.delete(key);
  }

  show(_camera: unknown, film: FlightReplay): void {
    const now = performance.now();

    if (now - this._writtenAt < WRITES_EVERY_MILLISECONDS) return;

    this._writtenAt = now;
    for (const [key, element] of this._elements) {
      const [who, name] = key.split("-") as [
        Who | "missile",
        NumberName | "health",
      ];

      if (name === "health") {
        const { health, isSeen } = jetOf(film, who as Who);
        const share = isSeen ? Math.max(health, 0) / FULL_HEALTH : 0;

        element.style.setProperty("--share", share.toFixed(2));
        continue;
      }

      const text = this._read(film, who, name);

      if (element.textContent !== text) element.textContent = text;
    }
  }

  protected _read(
    film: FlightReplay,
    who: Who | "missile",
    name: NumberName,
  ): string {
    const jet = who === "missile" ? null : jetOf(film, who);
    const { position, velocity, isSeen } = jet ?? film.subject;

    if (!isSeen) return "–";
    if (name === "speed") {
      return `${Math.round(velocity.length() * KNOTS)} kt`;
    }
    if (name === "height") {
      const feet = Math.round((position.y * FEET) / FEET_STEP) * FEET_STEP;

      return `${thousands.format(feet)} ft`;
    }
    if (name === "load") return jet ? `${jet.loadFactor.toFixed(1)} G` : "–";

    const other = jet ? film.otherOf(who as Who) : film.target;

    if (other?.isSeen !== true) return "–";

    const meters = position.distanceTo(other.position);

    return `${(meters / METERS_A_KILOMETER).toFixed(1)} km`;
  }
}
