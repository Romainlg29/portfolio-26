import { Explosions, EXPLOSIONS_QUALITY } from "@aeronautic/damage";
import type { CapturedShape } from "@aeronautic/core";
import { Object3D, Vector3 } from "three";
import type { QualityTier } from "@/quality";
import { isHeadset } from "@/quality/isHeadset";
import { solidScene } from "../clouds/solidScene";
import type { ShownJet } from "../combat/ShownFight";
import { drawsSmoke } from "../vr/wornDetail";
import { testDepth } from "./testDepth";
import { keepLit } from "./AirLight";
import { particleKinds } from "./kinds";
import type { Particles } from "./Particles";
import { scatter } from "./scatter";

/** How far a fireball reaches that is as large as that of a whole jet, metres. */
const RADIUS_METERS = 17;
/** Against what aeronautic has for its size: this one is full of fuel. */
const JET_SCALE = 1.4;
const SMOKE_SECONDS = 11;

/** Of its speed, what a blast of particles has. */
const PACE = 0.6;
const BALLS = 20;
const BALLS_METERS_PER_SECOND = 20;

const place = new Vector3();
const flight = new Vector3();

/** Aeronautic's explosions, in the world that goes by the visitor's jet. */
export class Blasts {
  readonly object: Object3D;

  protected readonly _explosions: Explosions;
  protected readonly _stopLight: () => void;
  protected readonly _particles: Particles;
  /** Where the jet is that blows up */
  protected readonly _jet = new Object3D();
  protected readonly _capture: CapturedShape;

  /** @param capture How a jet is shaped, for its pieces to come off it */
  constructor(particles: Particles, tier: QualityTier, capture: CapturedShape) {
    this._capture = capture;
    this._particles = particles;
    this._explosions = new Explosions({
      // One more lamp is one more to reckon with for all that is lit
      quality: { ...EXPLOSIONS_QUALITY[tier], lights: 0 },
      radiusMeters: RADIUS_METERS,
      smokeSeconds: SMOKE_SECONDS,
      // On its flat page a headset has no other depth to hide them by
      backdrop: isHeadset() ? solidScene : undefined,
    });
    this._stopLight = keepLit(this._explosions);
    this.object = this._explosions.group;
    this.object.add(this._jet);
  }

  /** @param scale Against that of a whole jet */
  explode(position: Vector3, velocity: Vector3, scale: number): void {
    if (!drawsSmoke()) {
      this._explodeInParticles(position, velocity, scale);

      return;
    }

    this._explosions.explode({
      position: position.toArray(),
      velocityMetersPerSecond: velocity.toArray(),
      scale,
    });
  }

  /** The end of a whole jet: its fire is as large as it is, and its pieces come off it. */
  explodeJet({
    position,
    velocity,
    attitude,
  }: Pick<ShownJet, "position" | "velocity" | "attitude">): void {
    if (!drawsSmoke()) {
      this._explodeInParticles(position, velocity, 1);

      return;
    }

    this._jet.position.copy(position);
    this._jet.quaternion.copy(attitude);
    this._explosions.explode({
      aircraft: { object: this._jet, capture: this._capture },
      velocityMetersPerSecond: velocity.toArray(),
      scale: JET_SCALE,
    });
  }

  clear(): void {
    this._explosions.clear();
  }

  /**
   * @param eye What is at the middle of the picture
   * @param pace How fast time goes by in what is shown
   * @hot
   */
  follow(eye: Vector3, pace: number): void {
    this.object.visible = drawsSmoke();
    testDepth(this.object);
    this.object.position.copy(eye).negate();
    this._explosions.timeScale = pace;
  }

  free(): void {
    this._stopLight();
    this._explosions.dispose();
  }

  /** For a headset that has no time for the other. */
  protected _explodeInParticles(
    position: Vector3,
    velocity: Vector3,
    scale: number,
  ): void {
    const { _particles: particles } = this;
    const balls = scale < 1 ? 1 : BALLS;

    for (let i = 0; i < balls; i += 1) {
      scatter(place.copy(position), 4 * scale);
      scatter(
        flight.copy(velocity).multiplyScalar(PACE),
        // Most stay at its heart
        BALLS_METERS_PER_SECOND * ((i + 1) / BALLS) ** 2,
      );
      // What is set off last is drawn over the others: some burn in the smoke
      particles.emit(particleKinds.embers, place, flight);
      if (i % 2 === 0) particles.emit(particleKinds.blackSmoke, place, flight);
    }
    flight.copy(velocity).multiplyScalar(PACE);
    particles.emit(particleKinds.fireball, position, flight);
    if (scale >= 1) particles.emit(particleKinds.flash, position, flight);
  }
}
