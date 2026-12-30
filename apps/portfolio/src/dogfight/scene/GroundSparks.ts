import { Vector3 } from "three";
import { hasBurst, hasLostLeg } from "../airfields/broken";
import { SKIDS } from "../airfields/skids";
import {
  type Foot,
  GEAR_LOCKED,
  isTouching,
  metersOver,
  TYRE_METERS,
  WHEELS,
} from "../airfields/wheels";
import type { ShownJet } from "../combat/ShownFight";
import type { GroundHeight } from "../combat/wreckOf";
import { particleKinds } from "./kinds";
import type { Particles } from "./Particles";
import { eitherWay } from "./scatter";

/** Higher than this nothing of a jet touches the ground. */
const NEAR_METERS = 6;
/** Slower than this nothing glows. */
const SPARKS_FROM_SPEED = 6;
/** Each place that grinds sparks as often as this, and smokes. */
const EVERY_METERS = 0.55;
const SMOKES_EVERY_METERS = 3;
const MOST_IN_A_FRAME = 14;
/** Of the jet's speed, what they fly off with, and how far apart. */
const DRAGGED = 0.7;
const SPREADS = 0.09;
const RISES = 0.07;

const place = new Vector3();
const flight = new Vector3();

/** What a jet throws up that slides on its skin or on a rim. */
export class GroundSparks {
  protected readonly _particles: Particles;
  protected readonly _groundHeight: GroundHeight;
  protected _meters = 0;

  constructor(particles: Particles, groundHeight: GroundHeight) {
    this._particles = particles;
    this._groundHeight = groundHeight;
  }

  /** @hot */
  follow(jet: ShownJet, seconds: number): void {
    const { position, velocity } = jet;
    const speed = velocity.length();

    if (
      !jet.isSeen ||
      speed < SPARKS_FROM_SPEED ||
      position.y - this._groundHeight(position.x, position.z) > NEAR_METERS
    ) {
      return;
    }

    const before = this._meters;

    this._meters += speed * seconds;

    const sparks = Math.min(
      countSince(before, this._meters, EVERY_METERS),
      MOST_IN_A_FRAME,
    );
    const smokes = countSince(before, this._meters, SMOKES_EVERY_METERS) > 0;

    for (const skid of SKIDS) this._grind(jet, skid, sparks, smokes);
    if (jet.gear < GEAR_LOCKED) return;
    for (let index = 0; index < WHEELS.length; index += 1) {
      if (hasBurst(jet.broken, index) && !hasLostLeg(jet.broken, index)) {
        this._grind(jet, WHEELS[index]!, sparks, smokes, TYRE_METERS);
      }
    }
  }

  /** @hot */
  // oxlint-disable-next-line max-params -- One object for each place and frame would be garbage
  protected _grind(
    jet: ShownJet,
    foot: Foot,
    sparks: number,
    smokes: boolean,
    sunk = 0,
  ): void {
    const meters = metersOver(foot, jet, this._groundHeight);

    if (!isTouching(foot, meters + sunk)) return;

    const speed = jet.velocity.length();

    for (let index = 0; index < sparks; index += 1) {
      this._leave(jet, foot, meters);
      flight.copy(jet.velocity).multiplyScalar(DRAGGED * Math.random());
      flight.x += eitherWay() * speed * SPREADS;
      flight.y += (0.2 + Math.random()) * speed * RISES;
      flight.z += eitherWay() * speed * SPREADS;
      this._particles.emit(particleKinds.groundSpark, place, flight);
    }
    if (!smokes) return;

    this._leave(jet, foot, meters);
    flight.copy(jet.velocity).multiplyScalar(0.15);
    this._particles.emit(particleKinds.groundDust, place, flight);
  }

  /**
   * Finds where on the ground the next one begins.
   * @hot
   */
  protected _leave(
    { position, attitude, velocity }: ShownJet,
    { foot }: Foot,
    meters: number,
  ): void {
    place
      .copy(foot)
      .applyQuaternion(attitude)
      .add(position)
      // Anywhere between this frame and the next one
      .addScaledVector(velocity, Math.random() / 60);
    place.y += 0.05 - meters;
  }
}

/** @hot */
const countSince = (before: number, now: number, every: number): number =>
  Math.floor(now / every) - Math.floor(before / every);
