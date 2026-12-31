import type { FlightMoment } from "../replay/flightMoments";
import type { FlightReplay } from "../replay/FlightReplay";
import { useFlightReplay } from "../replay/useFlightReplay";
import type { ClipView } from "./clipEdit";

/** Right after its launch, the camera would be inside of the jet. */
const AFTER_LAUNCH_SECONDS = 0.6;

const isSameView = (one: ClipView, other: ClipView): boolean =>
  one.shot === other.shot &&
  one.jet === other.jet &&
  one.missile === other.missile;

/** When a missile was launched. It is asked for only until it is followed. */
const launchOf = (missile: number, moments: readonly FlightMoment[]): number =>
  moments.find((one) => one.type === "launch" && one.missile === missile)
    ?.seconds ?? 0;

/** Has a replay be seen from where each part of a clip is to be. */
export class ClipCamera {
  protected readonly _film: FlightReplay;
  protected _view: ClipView | null = null;

  constructor(film: FlightReplay) {
    this._film = film;
  }

  /** Has the next view be taken anew, after a jump. */
  begin(): void {
    this._view = null;
  }

  /** @hot */
  follow(view: ClipView): void {
    const { _view: before } = this;

    // A hand that turns the camera has it already where the new pose is
    if (before === null || !isSameView(before, view)) this._take(view);
    this._view = view;
    this._takeMissile(view);
  }

  protected _take({ shot, jet, pose }: ClipView): void {
    const { _film: film } = this;

    film.follow(jet);
    film.film(shot);
    if (shot === "orbit" && pose) film.orbit.pose(pose);
  }

  /** @hot */
  protected _takeMissile({ missile, shot }: ClipView): void {
    if (missile === null || shot === "auto") return;

    const { _film: film } = this;
    const { flight, missile: followed } = useFlightReplay.getState();

    if (followed === missile || !film.missiles.has(missile)) return;

    const launched = flight ? launchOf(missile, flight.moments) : 0;

    if (film.seconds < launched + AFTER_LAUNCH_SECONDS) return;

    film.followMissile(missile);
  }
}
