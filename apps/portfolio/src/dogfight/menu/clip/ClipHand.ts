import type { ClipStudio } from "../../clips/ClipStudio";
import type { FlightReplay } from "../../replay/FlightReplay";
import { changeView } from "./editing";

/** Has a hand that turns the picture be the camera of that part of the clip. */
export class ClipHand {
  protected readonly _film: FlightReplay;
  protected readonly _clips: ClipStudio;

  constructor(film: FlightReplay, clips: ClipStudio) {
    this._film = film;
    this._clips = clips;
  }

  turn(rightPixels: number, downPixels: number): void {
    this._film.film("orbit");
    this._film.orbit.turn(rightPixels, downPixels);
    this._keep();
  }

  zoom(times: number): void {
    this._film.film("orbit");
    this._film.orbit.zoom(times);
    this._keep();
  }

  protected _keep(): void {
    const { _film: film, _clips: clips } = this;

    changeView({ film, clips }, { shot: "orbit", pose: film.orbit.wanted });
  }
}
