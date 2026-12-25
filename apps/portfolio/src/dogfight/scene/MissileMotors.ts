import {
  AfterburnerBatch,
  type AfterburnerNozzle,
} from "@aeronautic/afterburner";
import { Group, Object3D, Vector3 } from "three";
import type { QualityTier } from "@/quality";
import type { ShownFight } from "../combat/ShownFight";
import { LENGTH_METERS, MOST_MISSILES, RADIUS_METERS } from "./MissileBodies";

/** Under full daylight a flame has to hold its own. */
const EXPOSURE = 40;
const NOSE = new Vector3(0, 0, -1);
const along = new Vector3();

type Motor = { tail: Object3D; nozzle: AfterburnerNozzle };

/** The flames of the missiles whose motors burn, by aeronautic. */
export class MissileMotors extends Group {
  protected readonly _batch: AfterburnerBatch;
  protected readonly _motors: Motor[] = [];

  constructor(tier: QualityTier) {
    super();
    this._batch = new AfterburnerBatch({
      preset: "solid-booster",
      exposure: EXPOSURE,
      quality: tier === "high" ? "medium" : "low",
      haze: false,
    });
    this.add(this._batch.mesh);
    for (let i = 0; i < MOST_MISSILES; i += 1) {
      const tail = new Object3D();

      this._motors.push({
        tail,
        nozzle: this._batch.add({
          object: tail,
          nozzleRadiusMeters: RADIUS_METERS,
          throttle: 0,
        }),
      });
      this.add(tail);
    }
  }

  /** @hot */
  follow({ missiles, own }: ShownFight, pace: number): void {
    let count = 0;

    this._batch.timeScale = pace;
    for (const { follower, isBurning } of missiles.values()) {
      if (count === MOST_MISSILES) break;
      if (!isBurning) continue;

      const { tail, nozzle } = this._motors[count]!;

      along.copy(follower.velocity).normalize();
      tail.quaternion.setFromUnitVectors(NOSE, along);
      tail.position
        .subVectors(follower.position, own.position)
        .addScaledVector(along, -LENGTH_METERS / 2);
      tail.scale.setScalar(1);
      nozzle.throttle = 1;
      count += 1;
    }
    this._batch.mesh.visible = count > 0;
    // The others are out: too small to be seen
    for (; count < MOST_MISSILES; count += 1) {
      this._motors[count]!.tail.scale.setScalar(1e-6);
    }
  }

  /** Frees the graphics card of them. */
  free(): void {
    this._batch.dispose();
  }
}
