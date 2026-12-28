import { Vector3 } from "three";
import type { Reach, Rules } from "../flight/Rules";
import type { MissileKind, SensorTrack, View } from "../net/messages";

/** Between one that was worked out and the next. */
const RESTS_SECONDS = 0.25;
/** The jets turn meanwhile: what is shown glides to what was found. */
const GLIDES_SECONDS = 0.25;

type Flying = { readonly position: Vector3; readonly velocity: Vector3 };

/** The track that is locked or being locked, or else the first there is. */
const targetOf = ({ sensors }: View): SensorTrack | undefined =>
  sensors.tracks.find(({ id }) => id === sensors.selectedTrackId) ??
  sensors.tracks[0];

/**
 * From how far the chosen missile gets to the target, as the two jets fly. The
 * rules fly it to find out, one missile a frame, so it is some frames old. It
 * goes only by what the sensors know.
 */
export class LaunchReach {
  /** Null while there is no target whose range is known */
  current: Reach | null = null;

  protected readonly _rules: Rules;
  protected readonly _shot = {
    from: new Vector3(),
    velocity: new Vector3(),
    target: new Vector3(),
    targetVelocity: new Vector3(),
  };
  protected readonly _shown: Reach = { mostMeters: 0, noEscapeMeters: 0 };
  protected _found: Reach | null = null;
  protected _weapon: MissileKind | null = null;
  protected _trackId: number | null = null;
  protected _isSeeking = false;
  protected _restsFor = 0;

  constructor(rules: Rules) {
    this._rules = rules;
  }

  reset(): void {
    this.current = null;
    this._found = null;
    this._trackId = null;
    this._isSeeking = false;
    this._restsFor = 0;
  }

  /** @hot */
  advance(view: View, own: Flying, seconds: number): void {
    const track = targetOf(view);
    const { weapon } = view.you;

    if (!track || track.rangeMeters === null || track.velocity === null) {
      this.reset();

      return;
    }
    if (track.id !== this._trackId || weapon !== this._weapon) {
      this.reset();
      this._trackId = track.id;
      this._weapon = weapon;
    }
    if (this._isSeeking) this._seekOn();
    else {
      this._restsFor -= seconds;
      if (this._restsFor <= 0) this._seek(weapon, track, own);
    }
    this._glide(seconds);
  }

  /** @hot */
  protected _seek(kind: MissileKind, track: SensorTrack, own: Flying): void {
    const { from, velocity, target, targetVelocity } = this._shot;

    from.copy(own.position);
    velocity.copy(own.velocity);
    target
      .fromArray(track.direction)
      .multiplyScalar(track.rangeMeters!)
      .add(own.position);
    targetVelocity.fromArray(track.velocity!);
    this._rules.seekReach(kind, this._shot);
    this._isSeeking = true;
  }

  /** @hot */
  protected _seekOn(): void {
    const reach = this._rules.advanceReach();

    if (!reach) return;

    this._found = reach;
    this._isSeeking = false;
    this._restsFor = RESTS_SECONDS;
  }

  /** @hot */
  protected _glide(seconds: number): void {
    const { _found: found, _shown: shown } = this;

    if (!found) return;

    // The first one is there at once
    const share = this.current ? 1 - Math.exp(-seconds / GLIDES_SECONDS) : 1;

    shown.mostMeters += (found.mostMeters - shown.mostMeters) * share;
    shown.noEscapeMeters +=
      (found.noEscapeMeters - shown.noEscapeMeters) * share;
    this.current = shown;
  }
}
