import { BulletImpacts, type StopRound } from "@aeronautic/gunfire";
import { type Object3D, Vector3 } from "three";
import type { QualityTier } from "@/quality";
import { backdropForEyes } from "../clouds/solidScene";
import type { ShownJet } from "../combat/ShownFight";
import type { GroundHeight } from "../combat/wreckOf";
import { keepLit } from "./AirLight";
import { amountsOf } from "./amounts";
import { EXPOSURE } from "./exposure";
import { showGlare } from "./showGlare";
import { testDepth } from "./testDepth";

/**
 * Made to be seen from another jet in the light of day, some hundred metres off:
 * they are shells that burst, and not bullets.
 */
const LOOK = {
  hitFlashCandelas: 400_000,
  hitFlashSeconds: 0.07,
  hitFlashRadiusMeters: 0.35,
  sparkCandelas: 6000,
  sparkSpeedMetersPerSecond: 60,
  puffSquareMeters: 2.5,
  dustHeightMeters: 6,
  dustSquareMeters: 14,
  splashHeightMeters: 9,
  splashSquareMeters: 16,
} as const;

/** How far a jet reaches from its middle, metres: which way its skin faces, about. */
const HALF_WIDTH = 6.8;
const HALF_HEIGHT = 1;
const HALF_LENGTH = 9;
/** Which way it faces if nobody says where it was struck: up, as its back does. */
const BACK = new Vector3(0, 1, 0);

/** How far apart the land is measured, for the way it faces. */
const SLOPE_METERS = 6;
/** Halvings of a round's way in a frame, some 20 m: to less than a metre. */
const HALVINGS = 5;

const place = new Vector3();
const facing = new Vector3();

type Vector = readonly [number, number, number];

/**
 * What the rounds of guns throw up: sparks from a jet, dust from the land, and
 * spray from the sea. By aeronautic, in the world that goes by the visitor's jet.
 */
export class Strikes {
  readonly object: Object3D;

  protected readonly _impacts: BulletImpacts;
  protected readonly _groundHeight: GroundHeight;
  protected readonly _stopLight: () => void;
  /** The hits since the last frame */
  protected readonly _struck: { jet: ShownJet; at?: Vector }[] = [];

  constructor(tier: QualityTier, groundHeight: GroundHeight) {
    this._groundHeight = groundHeight;
    this._impacts = new BulletImpacts({
      ...LOOK,
      quality: amountsOf(tier).gun,
      exposure: EXPOSURE,
      backdrop: backdropForEyes(),
    });
    this._stopLight = keepLit(this._impacts);
    this.object = this._impacts.group;
  }

  /**
   * A round struck a jet. It is shown with the frame, where the jet is by then.
   * @param at Where, in its own frame: at its middle if nobody says
   */
  strike(jet: ShownJet, at?: Vector): void {
    this._struck.push({ jet, at });
  }

  /**
   * Ends the rounds that are in the land or the sea, and shows it.
   * @hot
   */
  readonly stopRound: StopRound = (from, to) => {
    if (!this._isUnder(to)) return false;

    // From above to under it: where between the two it went in
    let above = 0;
    let under = 1;

    for (let i = 0; i < HALVINGS; i += 1) {
      const middle = (above + under) / 2;

      if (this._isUnder(place.lerpVectors(from, to, middle))) under = middle;
      else above = middle;
    }
    place.lerpVectors(from, to, under).sub(this.object.position);
    this._land(facing.subVectors(to, from).normalize());

    return true;
  };

  clear(): void {
    this._struck.length = 0;
    this._impacts.clear();
  }

  /**
   * @param eye What is at the middle of the picture
   * @param seconds What went by for what is shown
   * @param pace How fast time goes by in it
   * @hot
   */
  follow(eye: Vector3, seconds: number, pace: number): void {
    this.object.position.copy(eye).negate();
    this._impacts.timeScale = pace;
    testDepth(this.object);
    showGlare(this._impacts.glare);
    for (const { jet, at } of this._struck) this._spark(jet, at, seconds);
    this._struck.length = 0;
  }

  free(): void {
    this._stopLight();
    this._impacts.dispose();
  }

  /** @param seconds What went by in this frame: aeronautic begins with the last one */
  protected _spark(
    { position, attitude, velocity }: ShownJet,
    [x, y, z]: Vector = [0, 0, 0],
    seconds: number,
  ): void {
    facing.set(x / HALF_WIDTH ** 2, y / HALF_HEIGHT ** 2, z / HALF_LENGTH ** 2);
    if (facing.lengthSq() === 0) facing.copy(BACK);
    place
      .set(x, y, z)
      .applyQuaternion(attitude)
      .add(position)
      .addScaledVector(velocity, -seconds);
    this._impacts.hit({
      surface: "metal",
      position: place.toArray(),
      normal: facing.applyQuaternion(attitude).toArray(),
      velocityMetersPerSecond: velocity.toArray(),
    });
  }

  /** @hot */
  protected _isUnder({ x, y, z }: Vector3): boolean {
    const { position } = this.object;

    return y - position.y <= this._groundHeight(x - position.x, z - position.z);
  }

  /** A round is in at `place`, on its way along `way`. */
  protected _land(way: Vector3): void {
    const { x, z } = place;
    const height = this._groundHeight(x, z);
    const isLand = height > 0;

    this._impacts.hit({
      surface: isLand ? "soil" : "water",
      position: [x, height, z],
      normal: isLand ? this._slopeAt(x, height, z) : [0, 1, 0],
      direction: way.toArray(),
    });
  }

  protected _slopeAt(x: number, height: number, z: number): Vector {
    const east = this._groundHeight(x + SLOPE_METERS, z) - height;
    const south = this._groundHeight(x, z + SLOPE_METERS) - height;

    return [-east, SLOPE_METERS, -south];
  }
}
