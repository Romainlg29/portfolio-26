/** In the thick of a cloud the canopy is as wet as it gets after so long. */
const SOAKS_SECONDS = 1.5;
/** From wet to dry, out in the wind. */
const DRIES_SECONDS = 6;
/** What of the light a cloud takes ahead of the eye for it to be a thick one. */
const THICK = 0.5;
/** The least that still wets the glass: a cloud's rim. */
const THIN = 0.05;
/** How fast water creeps over the glass, for how fast the air goes by. */
const CREEPS = 0.0022;

/** The water on the canopy: it gathers in clouds, creeps aft and dries. */
export class CanopyWater {
  /** 0 for dry to 1 for wet all over */
  wetness = 0;
  /** How far it has crept aft, in metres */
  flowMeters = 0;

  protected readonly _isCalm: boolean;

  /** @param isCalm Whether it stays where it is, for who asked for less motion */
  constructor(isCalm: boolean) {
    this._isCalm = isCalm;
  }

  /**
   * @param taken What a cloud takes of the light just ahead, 0 to 1
   * @param speed Of the air, in metres a second
   * @hot
   */
  advance(taken: number, speed: number, seconds: number): void {
    const gain = taken > THIN ? Math.min(taken / THICK, 1) / SOAKS_SECONDS : 0;
    const loss = gain > 0 ? 0 : 1 / DRIES_SECONDS;

    this.wetness = Math.min(
      Math.max(this.wetness + (gain - loss) * seconds, 0),
      1,
    );
    if (this.wetness === 0) this.flowMeters = 0;
    else if (!this._isCalm) this.flowMeters += speed * CREEPS * seconds;
  }

  /** As after a long time out of clouds. */
  dry(): void {
    this.wetness = 0;
    this.flowMeters = 0;
  }
}
