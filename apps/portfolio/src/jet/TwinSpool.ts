/**
 * A twin-spool engine with an afterburner, of about 75 kN dry and 110 kN lit:
 * what its dials would show. Its lags are a real one's, a little hurried.
 */

/** The throttle at which the afterburner is lit, and its stop. */
export const REHEAT_THROTTLE = 1;
export const MAXIMUM_THROTTLE = 1.1;

/** What an engine shows, written in place: read it at any frame. */
export type EngineReadings = {
  /** Of its full speed, the high-pressure spool's, 0 to 1: `N2` */
  coreShare: number;
  /** The fan's, 0 to 1: `N1` */
  fanShare: number;
  /** Of the gas as it leaves, the afterburner's flame included */
  exhaustKelvins: number;
  /** An estimate, for an engine of this thrust */
  fuelKilogramsPerSecond: number;
  /** What it gives of what the lever asks: 0 to 1, then to 1.1 with reheat */
  throttle: number;
  /** Of the afterburner's fuel, what burns, 0 to 1 */
  reheatShare: number;
};

/** What the engine is asked to do. */
export type EngineDemand = "stop" | "start" | "run";

const AMBIENT_KELVINS = 288;
const IDLE_KELVINS = 720;
const MILITARY_KELVINS = 1080;
const REHEAT_KELVINS = 2050;
/** The fuel is lit before there is much air to cool it: the start's peak. */
const LIGHT_OFF_KELVINS = 940;

const IDLE_CORE = 0.62;
const IDLE_FAN = 0.27;
/** The starter alone turns the core to here, where the fuel is lit. */
const LIGHT_OFF_CORE = 0.2;
const STARTER_CORE = 0.26;
/** Past this the fan gives the afterburner all the air it needs. */
const REHEAT_FAN = 0.93;

const IDLE_FUEL = 0.14;
const MILITARY_FUEL = 1.7;
const REHEAT_FUEL = 4.2;

/** Rates a second, or how quickly a lag closes in. */
const STARTER_RATE = 0.85;
const RUN_UP_PER_SECOND = 0.155;
const SLOWEST_ACCELERATION = 0.11;
const FASTEST_ACCELERATION = 0.3;
const DECELERATION_RATE = 1.5;
const RUN_DOWN_RATE = 0.6;
const FAN_RATE = 2.6;
const HEAT_RATE = 2.4;
const COOLING_RATE = 0.7;
const REHEAT_LIGHTS_PER_SECOND = 1.1;
const REHEAT_DIES_PER_SECOND = 2.6;

/** Slower than this, and colder than a glow, it is at rest. */
const AT_REST_CORE = 0.012;
const AT_REST_KELVINS = 420;
const AT_IDLE = 0.004;
/** Long frames are cut into steps no longer than this. */
const LONGEST_STEP_SECONDS = 1 / 30;

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const mix = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

/** Goes to a goal by no more than a step. */
const toward = (value: number, goal: number, step: number): number =>
  value < goal ? Math.min(goal, value + step) : Math.max(goal, value - step);

/** The share of a lag that a step closes. */
const closing = (rate: number, seconds: number): number =>
  1 - Math.exp(-rate * seconds);

/** One engine. The jet has two, each with its own. */
export class TwinSpool {
  readonly readings: EngineReadings = {
    coreShare: 0,
    fanShare: 0,
    exhaustKelvins: AMBIENT_KELVINS,
    fuelKilogramsPerSecond: 0,
    throttle: 0,
    reheatShare: 0,
  };

  protected _isLit = false;

  /** Whether its fuel burns: from then on it needs no starter's air. */
  get isLit(): boolean {
    return this._isLit;
  }

  /** Whether a start has come to idle, for the engine to be the lever's. */
  get isAtIdle(): boolean {
    return this._isLit && this.readings.coreShare >= IDLE_CORE - AT_IDLE;
  }

  /** Whether it has stopped turning, and glows no more. */
  get isAtRest(): boolean {
    const { coreShare, exhaustKelvins } = this.readings;

    return coreShare === 0 && exhaustKelvins < AT_REST_KELVINS;
  }

  /**
   * Turns it by some time, however long.
   * @param lever Where the throttle is, 0 to 1.1
   * @hot
   */
  step(seconds: number, demand: EngineDemand, lever: number): void {
    const count = Math.ceil(seconds / LONGEST_STEP_SECONDS);
    const short = seconds / count;

    for (let i = 0; i < count; i += 1) this._turn(short, demand, lever);
  }

  /** @hot */
  protected _turn(seconds: number, demand: EngineDemand, lever: number): void {
    const { readings } = this;
    const { coreShare } = readings;

    if (demand === "stop") this._isLit = false;
    else if (coreShare >= LIGHT_OFF_CORE) this._isLit = true;

    const dry = demand === "run" ? clamp(lever, 0, 1) : 0;

    if (!this._isLit) this._crank(seconds, demand === "start");
    else this._accelerate(seconds, mix(IDLE_CORE, 1, dry));

    this._turnFan(seconds);
    this._burn(seconds, demand === "run" ? lever : 0);
  }

  /** Turned by its starter, or left to run down.  @hot */
  protected _crank(seconds: number, isCranked: boolean): void {
    const { readings } = this;
    const goal = isCranked ? STARTER_CORE : 0;
    const rate = isCranked ? STARTER_RATE : RUN_DOWN_RATE;
    const core = mix(readings.coreShare, goal, closing(rate, seconds));

    readings.coreShare = !isCranked && core < AT_REST_CORE ? 0 : core;
  }

  /**
   * Fuel can only be added as fast as the air comes: an engine is slow off
   * idle, and quick once it turns.
   * @hot
   */
  protected _accelerate(seconds: number, goal: number): void {
    const { readings } = this;
    const { coreShare } = readings;

    if (goal < coreShare) {
      readings.coreShare = mix(
        coreShare,
        goal,
        closing(DECELERATION_RATE, seconds),
      );

      return;
    }

    const turning = clamp((coreShare - IDLE_CORE) / (1 - IDLE_CORE), 0, 1);
    const rate =
      coreShare < IDLE_CORE
        ? RUN_UP_PER_SECOND
        : mix(SLOWEST_ACCELERATION, FASTEST_ACCELERATION, turning);

    readings.coreShare = toward(coreShare, goal, rate * seconds);
  }

  /** The fan has no shaft to the core: the gas alone turns it.  @hot */
  protected _turnFan(seconds: number): void {
    const { readings } = this;
    const { coreShare } = readings;
    const goal =
      coreShare < IDLE_CORE
        ? IDLE_FAN * (coreShare / IDLE_CORE) ** 2
        : mix(IDLE_FAN, 1, (coreShare - IDLE_CORE) / (1 - IDLE_CORE));

    readings.fanShare = mix(
      readings.fanShare,
      goal,
      closing(FAN_RATE, seconds),
    );
  }

  /** The afterburner, the heat and the fuel.  @hot */
  protected _burn(seconds: number, lever: number): void {
    const { readings } = this;
    const { fanShare, coreShare } = readings;
    const dry = clamp((fanShare - IDLE_FAN) / (1 - IDLE_FAN), 0, 1);
    const asked = clamp(
      (lever - REHEAT_THROTTLE) / (MAXIMUM_THROTTLE - REHEAT_THROTTLE),
      0,
      1,
    );
    const reheat = this._isLit && fanShare > REHEAT_FAN ? asked : 0;
    const rate =
      reheat > readings.reheatShare
        ? REHEAT_LIGHTS_PER_SECOND
        : REHEAT_DIES_PER_SECOND;

    readings.reheatShare = toward(readings.reheatShare, reheat, rate * seconds);
    readings.throttle =
      dry + readings.reheatShare * (MAXIMUM_THROTTLE - REHEAT_THROTTLE);

    // At idle speed the air has come up to the fuel, and the peak is past
    const peak = clamp((IDLE_CORE - coreShare) / (IDLE_CORE - 0.4), 0, 1);
    const burning =
      mix(IDLE_KELVINS, MILITARY_KELVINS, dry) +
      peak * (LIGHT_OFF_KELVINS - IDLE_KELVINS);
    const goal = this._isLit
      ? mix(burning, REHEAT_KELVINS, Math.sqrt(readings.reheatShare))
      : AMBIENT_KELVINS;

    readings.exhaustKelvins = mix(
      readings.exhaustKelvins,
      goal,
      closing(this._isLit ? HEAT_RATE : COOLING_RATE, seconds),
    );
    readings.fuelKilogramsPerSecond = this._isLit
      ? mix(IDLE_FUEL, MILITARY_FUEL, dry ** 1.6) +
        REHEAT_FUEL * readings.reheatShare
      : 0;
  }
}
