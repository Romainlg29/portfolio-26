import type { FlightMoment } from "../replay/flightMoments";
import type { FlightReplay } from "../replay/FlightReplay";
import { useFlightReplay } from "../replay/useFlightReplay";
import { type ClipCut, placeAt } from "./clipEdit";

/** Right after its launch, the camera would be inside of the jet. */
const AFTER_LAUNCH_SECONDS = 0.6;

const isSameView = (one: ClipCut, other: ClipCut): boolean =>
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
  protected _cut: ClipCut | null = null;
  protected _place = -1;
  protected _seconds = -Infinity;

  constructor(film: FlightReplay) {
    this._film = film;
  }

  /** Has the next view be taken anew. */
  begin(): void {
    this._cut = null;
  }

  /** @hot */
  follow(cuts: readonly ClipCut[]): void {
    const { _film: film, _cut: before } = this;
    const { seconds } = film;
    const place = placeAt(cuts, seconds);
    const cut = cuts[place];

    if (!cut) return;

    const isGoingOn =
      before !== null && place === this._place && seconds >= this._seconds;

    // A hand that turns the camera has it already where the new pose is
    if (!isGoingOn || !isSameView(before, cut)) this._take(cut);
    this._cut = cut;
    this._place = place;
    this._seconds = seconds;
    this._takeMissile(cut);
  }

  protected _take({ shot, jet, pose }: ClipCut): void {
    const { _film: film } = this;

    film.follow(jet);
    film.film(shot);
    if (shot === "orbit" && pose) film.orbit.pose(pose);
  }

  /** @hot */
  protected _takeMissile({ missile, shot }: ClipCut): void {
    if (missile === null || shot === "auto") return;

    const { _film: film } = this;
    const { flight, missile: followed } = useFlightReplay.getState();

    if (followed === missile || !film.missiles.has(missile)) return;

    const launched = flight ? launchOf(missile, flight.moments) : 0;

    if (film.seconds < launched + AFTER_LAUNCH_SECONDS) return;

    film.followMissile(missile);
  }
}
