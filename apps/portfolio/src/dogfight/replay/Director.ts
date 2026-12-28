import { type Cut, cutAt, directFlight } from "./directFlight";
import type { OpenFlight } from "./useFlightReplay";

/** What the director can have the camera do. */
export type Crew = {
  /** Films a jet, or a missile while it is in the air */
  film: (cut: Cut) => void;
};

/** Chooses what is filmed and how, as the flight goes by. */
export class Director {
  protected readonly _crew: Crew;
  protected _cuts: readonly Cut[] = [];
  protected _place = -1;

  constructor(crew: Crew) {
    this._crew = crew;
  }

  /** Reads what is to come. */
  prepare(flight: Pick<OpenFlight, "moments" | "jets" | "endSeconds">): void {
    this._cuts = directFlight(flight);
    this._place = -1;
  }

  /** Has the next moment filmed anew, whatever was filmed until now. */
  begin(): void {
    this._place = -1;
  }

  /** @hot */
  follow(seconds: number): void {
    if (this._cuts.length === 0) return;

    const place = cutAt(this._cuts, seconds);

    if (place === this._place) return;

    this._place = place;
    this._crew.film(this._cuts[place]!);
  }
}
