import { CameraShake } from "@aeronautic/core";
import { type PerspectiveCamera, Vector3 } from "three";
import type { InFull, Theatre } from "../replay/Theatre";
import { type Boom, boomShareOf } from "../sound/boom";
import { BoomEar } from "./BoomEar";

/** How hard the loudest one throws what films it. */
const JOLT_METERS_PER_SECOND = 0.22;
const JOLT_SECONDS = 0.05;
/** Of that, what goes to a side. */
const ASIDE = 0.4;

const ear = new Vector3();

/** The shock waves of both jets that are drawn in full, as they reach the camera. */
export class SonicBooms {
  protected readonly _theatre: Theatre;
  protected readonly _isCalm: boolean;
  protected readonly _shake = new CameraShake();
  protected readonly _ears: Readonly<Record<InFull, BoomEar>> = {
    own: new BoomEar(),
    nearest: new BoomEar(),
  };

  /** @param isCalm Whether the visitor asked for less movement */
  constructor(theatre: Theatre, isCalm: boolean) {
    this._theatre = theatre;
    this._isCalm = isCalm;
  }

  /** Returns how to stop. */
  connect(): () => void {
    return this._theatre.listen({
      onCut: () => {
        this._shake.reset();
        this._ears.own.forget();
        this._ears.nearest.forget();
      },
      // The way behind it is that of the jet that it was before
      onNearest: () => this._ears.nearest.forget(),
    });
  }

  /**
   * Puts the camera back where it was, before it is placed anew.
   * @hot
   */
  release(): void {
    this._shake.restore();
  }

  /**
   * Listens from a camera that has just been placed, and shakes it.
   * @param isHeld Whether it may not be shaken: whoever moves a head that is worn
   *   makes its wearer sick
   * @hot
   */
  follow(camera: PerspectiveCamera, seconds: number, isHeld: boolean): void {
    this._hear("own", camera, seconds);
    this._hear("nearest", camera, seconds);
    this._shake.update(seconds);
    if (!isHeld && !this._isCalm) this._shake.apply(camera);
  }

  /** @hot */
  protected _hear(
    inFull: InFull,
    camera: PerspectiveCamera,
    seconds: number,
  ): void {
    const { _theatre: theatre } = this;

    ear.addVectors(theatre.shown.own.position, camera.position);

    const boom = this._ears[inFull].follow(theatre.jetOf(inFull), ear, seconds);

    if (boom) this._clap(boom);
  }

  protected _clap(boom: Boom): void {
    const speed = JOLT_METERS_PER_SECOND * boomShareOf(boom);

    this._shake.jolt(
      [speed * ASIDE * (Math.random() < 0.5 ? -1 : 1), speed, 0],
      JOLT_SECONDS,
    );
    this._theatre.tellBoom(boom);
  }
}
