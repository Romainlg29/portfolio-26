import { uniform } from "three/tsl";
import type { StationName } from "@/router";
import { Spring } from "@/scene/Spring";

const STIFFNESS = 2.6;

/** How the hangar's light is shared out, for the picture of a station. */
type Shares = {
  /** Of the strips' light, what the jet takes */
  shine: number;
  /** What the jet gets from all round, whichever way its skin faces */
  glow: number;
  /** What it gets from the floor the strips light, from below */
  bounce: number;
  /** Of the night's baked light, what is seen on the hangar itself */
  room: number;
  /** Of the glow of the air under the strips */
  haze: number;
  /** Of the work lamps before the exhaust tunnel */
  lamps: number;
};

/** Enough light to trace the jet, and to tell its flank from its belly. */
const SILHOUETTE: Shares = {
  shine: 1.4,
  glow: 0.014,
  bounce: 0.14,
  room: 1,
  haze: 1,
  lamps: 0.3,
};
/** Its dark side can be read, before walls that are no brighter than it. */
const AT_WORK: Shares = {
  shine: 2.4,
  glow: 0.02,
  bounce: 0.25,
  room: 0.35,
  haze: 0.35,
  lamps: 1,
};
/** Eyes used to the dark see the walls. The haze is a card by the seat. */
const FROM_THE_SEAT: Shares = {
  shine: 2.4,
  glow: 0.028,
  bounce: 0.06,
  room: 18,
  haze: 0,
  lamps: 0.5,
};

/** Against the day, whose gap gives it a rim. */
const BY_DAY: Shares = {
  shine: 2.4,
  glow: 0.022,
  bounce: 0.03,
  room: 1,
  haze: 1,
  lamps: 0.3,
};

const MOODS: Readonly<Partial<Record<StationName, Shares>>> = {
  jet: AT_WORK,
  cockpit: FROM_THE_SEAT,
  doors: BY_DAY,
};

const inOrder = ({ shine, glow, bounce, room, haze, lamps }: Shares) =>
  [shine, glow, bounce, room, haze, lamps] as const;

/** The light of each station, and the turn from one to the next. */
export class Mood {
  readonly shine = uniform(SILHOUETTE.shine);
  readonly glow = uniform(SILHOUETTE.glow);
  readonly bounce = uniform(SILHOUETTE.bounce);
  readonly room = uniform(SILHOUETTE.room);
  readonly haze = uniform(SILHOUETTE.haze);
  readonly lamps = uniform(SILHOUETTE.lamps);

  protected readonly _uniforms = [
    this.shine,
    this.glow,
    this.bounce,
    this.room,
    this.haze,
    this.lamps,
  ];
  protected readonly _spring = new Spring(this._uniforms.length, STIFFNESS);
  protected _hasStarted = false;

  /** Turns to the light of a station: at once for the first. */
  turnTo(station: StationName, isCut = false): void {
    this._spring.goals.set(inOrder(MOODS[station] ?? SILHOUETTE));
    if (isCut || !this._hasStarted) this._spring.settle();
    this._hasStarted = true;
  }

  /**
   * Turns it by a frame.
   * @returns Whether it changed
   * @hot
   */
  update(deltaSeconds: number): boolean {
    const { values } = this._spring;
    let hasChanged = this._spring.step(deltaSeconds);

    for (let i = 0; i < values.length; i += 1) {
      const share = this._uniforms[i]!;

      hasChanged ||= share.value !== values[i];
      share.value = values[i]!;
    }

    return hasChanged;
  }
}
