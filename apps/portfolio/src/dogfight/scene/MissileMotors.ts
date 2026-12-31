import { AfterburnerBatch } from "@aeronautic/afterburner";
import type { Flight } from "@aeronautic/core";
import { Group, Object3D, Vector3 } from "three";
import { UNLIT_FLAMES } from "@/jet/engine/unlitFlames";
import type { QualityTier } from "@/quality";
import { backdropForEyes } from "../clouds/solidScene";
import type { ShownFight } from "../combat/ShownFight";
import { MISSILES } from "./MissileBodies";
import { MotorGlints } from "./MotorGlints";
import { testDepth } from "./testDepth";

/** They burn for seconds, so of many missiles in the air only a few do. */
const MOST_MOTORS = 12;
/** Under full daylight a flame has to hold its own. */
const EXPOSURE = 10;
/** Over its smoke, which is all round it and would hide it from close by. */
const RENDER_ORDER = 2;
/** What all flames are made for. Each is then as wide as its nozzle. */
const RADIUS_METERS = 0.1;
const NOSE = new Vector3(0, 0, -1);
const along = new Vector3();

/** The flames of the missiles whose motors burn, by aeronautic. */
export class MissileMotors extends Group {
  protected readonly _batch: AfterburnerBatch;
  protected readonly _glints = new MotorGlints(MOST_MOTORS);
  protected readonly _tails: Object3D[] = [];

  /** @param flight The air they fly in */
  constructor(tier: QualityTier, flight: Flight) {
    super();
    this._batch = new AfterburnerBatch({
      preset: "solid-booster",
      exposure: EXPOSURE,
      quality: UNLIT_FLAMES[tier === "high" ? "medium" : "low"],
      haze: false,
      backdrop: backdropForEyes(),
    });
    this._batch.flight = flight;
    this._batch.mesh.renderOrder = RENDER_ORDER;
    this.add(this._batch.mesh, this._glints);
    for (let i = 0; i < MOST_MOTORS; i += 1) {
      const tail = new Object3D();

      this._tails.push(tail);
      this._batch.add({
        object: tail,
        nozzleRadiusMeters: RADIUS_METERS,
        throttle: 1,
      });
      this.add(tail);
    }
  }

  /** @hot */
  follow({ missiles, own }: ShownFight, pace: number): void {
    let count = 0;

    testDepth(this._batch.mesh);
    this._batch.timeScale = pace;
    for (const { follower, isBurning, kind } of missiles.values()) {
      if (count === MOST_MOTORS) break;
      if (!isBurning) continue;

      const tail = this._tails[count]!;
      const { tailMeters, nozzleMeters } = MISSILES[kind];

      along.copy(follower.velocity).normalize();
      tail.quaternion.setFromUnitVectors(NOSE, along);
      tail.position
        .subVectors(follower.position, own.position)
        .addScaledVector(along, -tailMeters);
      tail.scale.setScalar(nozzleMeters / RADIUS_METERS);
      this._glints.light(count, tail.position);
      count += 1;
    }
    this._glints.putOut(count);
    this._batch.mesh.visible = count > 0;
    // The others are out: too small to be seen. One is always as large as it
    // is, for `FlightReady` to have its shader made
    for (let i = Math.max(count, 1); i < MOST_MOTORS; i += 1) {
      this._tails[i]!.scale.setScalar(1e-6);
    }
  }

  /** Frees the graphics card of them. */
  free(): void {
    this._batch.dispose();
    this._glints.free();
  }
}
