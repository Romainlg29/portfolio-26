import type { Vector3 } from "three";
import { SEATS, type Who } from "../combat/seats";
import { jetOf } from "../combat/ShownFight";
import type { Rules } from "../flight/Rules";
import type { Side } from "../net/messages";
import { FlightFrame } from "./FlightFrame";

/** Every third of the fifteen frames a second: a turn is still round. */
const FRAMES_BETWEEN = 3;
export const PLACES_A_SECOND = 5;
/** Of a frame that is drawn, as reading must not hold it up. */
const READS_MILLISECONDS = 2.5;

/** Where something flew, at each place from its first on. */
export class Track {
  /** The place of the first in the flight */
  readonly from: number;
  /** x, y and z of each, not a number where it was not there */
  readonly places: number[] = [];

  constructor(from: number) {
    this.from = from;
  }

  /** The place after its last. */
  get until(): number {
    return this.from + this.places.length / 3;
  }

  /** @hot */
  isAt(place: number): boolean {
    return (
      place >= this.from &&
      place < this.until &&
      !Number.isNaN(this.places[(place - this.from) * 3]!)
    );
  }

  /** @hot */
  write(out: Vector3, place: number): Vector3 {
    return out.fromArray(this.places, (place - this.from) * 3);
  }

  add(place: number, { x, y, z }: Vector3): void {
    while (this.until < place) this.places.push(NaN, NaN, NaN);
    this.places.push(x, y, z);
  }
}

/** A jet's, with what there is to draw a graph of. */
export class JetTrack extends Track {
  readonly speeds: number[] = [];
  readonly loads: number[] = [];
}

/** A missile's, and whether the visitor's own side launched it. */
export class MissileTrack extends Track {
  readonly isOwn: boolean;

  constructor(from: number, isOwn: boolean) {
    super(from);
    this.isOwn = isOwn;
  }
}

/** Of all that was flown over: west, north, east and south, in metres. */
export type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/**
 * The ways that all jets and missiles flew, of the whole flight, for what shows
 * more than a moment of it. It is read a little in each frame, while the
 * flight is shown already.
 */
export class FlightTracks {
  readonly jets = new Map<Who, JetTrack>();
  readonly missiles = new Map<number, MissileTrack>();
  readonly bounds: Bounds = { left: 0, top: 0, right: 0, bottom: 0 };

  protected readonly _rules: Rules;
  protected readonly _frame = new FlightFrame();
  protected _side: Side = "one";
  protected _frames = 0;
  protected _next = 0;

  constructor(rules: Rules) {
    this._rules = rules;
  }

  get isWhole(): boolean {
    return this._frames > 0 && this._next >= this._frames;
  }

  /** Begins anew, with the recording that the rules have open. */
  begin(frames: number, side: Side): void {
    this.jets.clear();
    this.missiles.clear();
    this._frames = frames;
    this._side = side;
    this._next = 0;
    this.bounds.left = Infinity;
    this.bounds.top = Infinity;
    this.bounds.right = -Infinity;
    this.bounds.bottom = -Infinity;
  }

  /**
   * Reads on for a moment.
   * @returns Whether that was the last of it
   */
  readOn(milliseconds = READS_MILLISECONDS): boolean {
    if (this.isWhole) return false;

    const until = performance.now() + milliseconds;

    while (!this.isWhole && performance.now() < until) this._readNext();

    return this.isWhole;
  }

  protected _readNext(): void {
    const { _frame: frame } = this;
    const place = this._next / FRAMES_BETWEEN;
    const isRead = frame.read(this._rules, this._next, this._side);

    this._next += FRAMES_BETWEEN;
    if (!isRead) return;

    for (const who of SEATS) this._readJet(who, place);
    for (let i = 0; i < frame.count; i += 1) {
      const { id, position } = frame.missiles[i]!;
      let track = this.missiles.get(id);

      if (!track) {
        track = new MissileTrack(place, frame.ownMissiles.has(id));
        this.missiles.set(id, track);
      }
      track.add(place, position);
    }
  }

  protected _readJet(who: Who, place: number): void {
    const jet = jetOf(this._frame, who);

    if (!jet.isSeen) return;

    const { position, velocity, loadFactor } = jet;
    const { bounds } = this;
    const track = this.jets.get(who) ?? new JetTrack(place);

    this.jets.set(who, track);
    track.add(place, position);
    track.speeds[place - track.from] = velocity.length();
    track.loads[place - track.from] = loadFactor;
    bounds.left = Math.min(bounds.left, position.x);
    bounds.right = Math.max(bounds.right, position.x);
    bounds.top = Math.min(bounds.top, position.z);
    bounds.bottom = Math.max(bounds.bottom, position.z);
  }
}
