import { Gunfire, GUNFIRE_QUALITY, type StopRound } from "@aeronautic/gunfire";
import type { Vector3 } from "three";
import type { QualityTier } from "@/quality";
import { backdropForEyes } from "../clouds/solidScene";
import type { ShownJet } from "../combat/ShownFight";
import { createFlight, writeFlight } from "./airspeed";
import { keepLit } from "./AirLight";
import { amountsOf } from "./amounts";
import { EXPOSURE } from "./exposure";
import { showGlare } from "./showGlare";
import { testDepth } from "./testDepth";

/** As the server's gun: `crates/combat/src/gun.rs`. */
const ROUNDS_PER_MINUTE = 28 * 60;
const MUZZLE_METERS_PER_SECOND = 1050;
const ROUND_SECONDS = 1.4;
/** Its rounds go up to 0.0025 to each side, all alike: as wide as that is at its σ */
const DISPERSION_RADIANS = 0.0025 / Math.sqrt(3);
/** There no air slows them: so long that it does not show. */
const NEVER_SLOWED_SECONDS = 1e5;

/** Beside the cockpit, in the jet's own frame. */
const MUZZLE = [0.95, 0.35, -4.2] as const;

/**
 * Every other round, and each as bright as a welder's arc: a real one's is lost in
 * the light of day, and here a pilot aims by them.
 */
const TRACER_EVERY = 2;
const TRACER_CANDELAS = 60_000;
const TRACER_RADIUS_METERS = 0.05;
/** Brighter and longer than a rifle's: this one has to show beside a sunlit jet. */
const FLASH_CANDELAS = 60_000;
const FLASH_LENGTH_METERS = 1.6;

/**
 * The gun of one jet, by aeronautic: its flash, its tracers, and the smoke that it
 * leaves in the air.
 */
export class JetGun {
  protected readonly _gunfire: Gunfire;
  protected readonly _flight = createFlight();
  protected readonly _stopLight: () => void;

  /** @param stopRound Says which rounds are in the ground, by the scene's places */
  constructor(tier: QualityTier, stopRound: StopRound) {
    this._gunfire = new Gunfire({
      muzzles: [{ at: MUZZLE }],
      // One more lamp is one more to reckon with for all that is lit
      quality: { ...GUNFIRE_QUALITY[amountsOf(tier).gun], lights: 0 },
      flight: this._flight,
      backdrop: backdropForEyes(),
      stopRound,
      exposure: EXPOSURE,
      roundsPerMinute: ROUNDS_PER_MINUTE,
      tracerSpeedMetersPerSecond: MUZZLE_METERS_PER_SECOND,
      tracerHalfSpeedSeconds: NEVER_SLOWED_SECONDS,
      tracerSeconds: ROUND_SECONDS,
      dispersionRadians: DISPERSION_RADIANS,
      tracerEvery: TRACER_EVERY,
      tracerCandelas: TRACER_CANDELAS,
      tracerRadiusMeters: TRACER_RADIUS_METERS,
      flashCandelas: FLASH_CANDELAS,
      flashLengthMeters: FLASH_LENGTH_METERS,
    });
    this._stopLight = keepLit(this._gunfire);
  }

  /** To be in the scene. */
  get object(): Gunfire["group"] {
    return this._gunfire.group;
  }

  /**
   * @param jet Whose it is
   * @param eye What is at the middle of the picture
   * @param pace How fast time goes by in what is shown
   * @param isOn Whether the jet flies, and not only what is left of it
   * @hot
   */
  follow(jet: ShownJet, eye: Vector3, pace: number, isOn: boolean): void {
    const { _gunfire: gunfire } = this;
    const { group, state } = gunfire;
    const isFiring = isOn && jet.isSeen && jet.isFiring;

    gunfire.timeScale = pace;
    writeFlight(this._flight, jet);
    group.position.subVectors(jet.position, eye);
    group.quaternion.copy(jet.attitude);
    testDepth(group);
    showGlare(gunfire.glare);
    if (isFiring === state.firing) return;

    if (isFiring) gunfire.start();
    else gunfire.stop();
  }

  /** Nothing of it is in the air any more: what is shown next is another moment. */
  clear(): void {
    this._gunfire.clear();
  }

  /** Frees the graphics card of it. */
  free(): void {
    this._stopLight();
    this._gunfire.dispose();
  }
}
