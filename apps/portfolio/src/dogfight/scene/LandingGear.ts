import { Airframe } from "@aeronautic/controls";
import { MathUtils, Object3D, Vector3 } from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { Paint } from "@/deck/useLook";
import { coatOf } from "@/jet/Coat";
import type { JetModel } from "@/jet/jetModels";
import { FOLDED_DOORS, GEAR_CLIP } from "@/jet/landingGear";
import { hasBurst, hasLostLeg } from "../airfields/broken";
import {
  GEAR_LOCKED,
  isTouching,
  metersOver,
  TYRE_METERS,
  type Wheel,
  WHEELS,
} from "../airfields/wheels";
import type { ShownJet } from "../combat/ShownFight";
import type { GroundHeight } from "../combat/wreckOf";
import { LostLeg } from "./LostLeg";

/** As long as the legs take in `crates/combat/src/systems.rs`. */
const FOLDS_SECONDS = 4;
/** How long a wheel turns on once it has left the ground. */
const TURNS_ON_SECONDS = 4;
/** What the nose wheel makes of the pedals, and how fast that is no more. */
const STEERS_RADIANS = 0.7;
const STEERS_UP_TO = 40;
/** The farthest a leg goes in before it breaks. */
const GOES_IN_METERS = 0.35;

/** Of a wheel, what is left of it without its tyre. */
const RIM_SHARE = 0.72;

const ahead = new Vector3();
const AXLE = new Vector3(1, 0, 0);

/** One leg, with what the ground does to it. */
class Leg {
  protected readonly _wheel: Object3D;
  protected readonly _oleo: Object3D;
  protected readonly _of: Wheel;
  protected readonly _index: number;
  /** Where the clip leaves the oleo once the leg is down */
  protected _restsAt: number | null = null;
  protected _turned = 0;
  protected _turnsAt = 0;

  /** @param index Its place in `WHEELS` */
  constructor(gear: Object3D, of: Wheel, index: number) {
    this._index = index;
    this._wheel = gear.getObjectByName(of.wheel)!;
    this._oleo = gear.getObjectByName(`CTRL_Gear_${of.part}_Oleo`)!;
    this._of = of;
  }

  /** The clip moves it again. */
  fold(): void {
    if (this._restsAt !== null) this._oleo.position.x = this._restsAt;
    this._restsAt = null;
  }

  /**
   * @param metersPerSecond Ahead, over the ground
   * @hot
   */
  roll(
    jet: ShownJet,
    metersPerSecond: number,
    groundHeight: GroundHeight,
    seconds: number,
  ): void {
    const { hangsMeters, radiusMeters } = this._of;
    const isBurst = hasBurst(jet.broken, this._index);
    const meters =
      metersOver(this._of, jet, groundHeight) + (isBurst ? TYRE_METERS : 0);

    this._wheel.scale.setScalar(isBurst ? RIM_SHARE : 1);

    this._restsAt ??= this._oleo.position.x;
    this._oleo.position.x =
      this._restsAt + MathUtils.clamp(meters, -GOES_IN_METERS, hangsMeters);
    if (isTouching(this._of, meters)) {
      this._turnsAt = metersPerSecond / radiusMeters;
    } else this._turnsAt *= Math.exp(-seconds / TURNS_ON_SECONDS);

    this._turned = (this._turned + this._turnsAt * seconds) % (Math.PI * 2);
    this._wheel.quaternion.setFromAxisAngle(AXLE, this._turned);
  }
}

/**
 * The legs, wheels and doors under a jet that flies, which come out and go in.
 * It is a model of its own: the jet's has them folded away for good, so that a jet
 * with its gear in, as nearly all are, costs nothing more to draw.
 */
export class LandingGear extends Object3D {
  protected readonly _rig: Airframe;
  protected readonly _gear: Object3D;
  protected readonly _legs: readonly Leg[];
  /** The same, once they are gone */
  protected readonly _lost: readonly LostLeg[];
  protected readonly _steered: Object3D;
  /** What the jet's own model has in its place, if it is fine enough */
  protected readonly _doors: Object3D | undefined;
  protected _out = 0;
  protected _shownOut: number | null = null;
  protected _isSettled = false;

  /** @param jet The model that it goes under */
  constructor({ scene, animations }: JetModel, jet: Object3D) {
    super();
    this.name = "LandingGear";
    this._gear = clone(scene);
    this._rig = new Airframe(this._gear, { animations });
    this._legs = WHEELS.map(
      (wheel, index) => new Leg(this._gear, wheel, index),
    );
    this._lost = WHEELS.map(
      ({ part }) =>
        new LostLeg(
          this._gear.getObjectByName(`HINGE_Gear_${part}_Fold`)!,
          this._gear,
        ),
    );
    this._steered = this._gear.getObjectByName("CTRL_Gear_Nose_C_Steer")!;
    this._doors = jet.getObjectByName(FOLDED_DOORS);
    this.visible = false;
    this.add(this._gear);
  }

  /** It is another jet from now on, or another moment: nothing moves to there. */
  settle(): void {
    this._isSettled = false;
  }

  /** @hot */
  paint(paint: Paint): void {
    if (this.visible) coatOf(this._gear).paint(paint);
  }

  /**
   * @param seconds That went by for the jet
   * @hot
   */
  follow(jet: ShownJet, groundHeight: GroundHeight, seconds: number): void {
    const passed = this._isSettled ? seconds : 0;
    // Others tell of it now and then, and a recorded flight only of in or out
    const reach = this._isSettled ? seconds / FOLDS_SECONDS : 1;

    this._out += MathUtils.clamp(jet.gear - this._out, -reach, reach);
    this._isSettled = true;
    this.visible = this._out > 0;
    if (this._doors) this._doors.visible = !this.visible;
    if (!this.visible) return;

    this._fold();
    if (this._out >= GEAR_LOCKED) this._roll(jet, groundHeight, seconds);
    for (let index = 0; index < this._lost.length; index += 1) {
      this._lost[index]!.follow(
        hasLostLeg(jet.broken, index),
        jet,
        groundHeight,
        passed,
      );
    }
  }

  free(): void {
    this._rig.dispose();
  }

  /** @hot */
  protected _fold(): void {
    if (this._out === this._shownOut) return;

    this._shownOut = this._out;
    for (const leg of this._legs) leg.fold();
    this._rig.setClip(GEAR_CLIP, 1 - this._out, Infinity);
    this._rig.update(1);
  }

  /** @hot */
  protected _roll(
    jet: ShownJet,
    groundHeight: GroundHeight,
    seconds: number,
  ): void {
    const speed = ahead
      .set(0, 0, -1)
      .applyQuaternion(jet.attitude)
      .dot(jet.velocity);
    const steers = Math.max(1 - Math.abs(speed) / STEERS_UP_TO, 0);

    for (const leg of this._legs) leg.roll(jet, speed, groundHeight, seconds);
    // Turned to the left is positive, and so is a nose that the pedals push right
    this._steered.quaternion.setFromAxisAngle(
      AXLE,
      -jet.surfaces.z * STEERS_RADIANS * steers,
    );
  }
}
