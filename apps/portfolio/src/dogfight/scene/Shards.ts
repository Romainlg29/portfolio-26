import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import type { ShownJet } from "../combat/ShownFight";

const MOST = 96;
const LIVES_SECONDS = 3.5;
const GRAVITY = 9.80665;
/** Light and flat: the air has them at once, and they stay behind. */
const FALLS_METERS_PER_SECOND = 32;
const THROWN_METERS_PER_SECOND = 14;
const LEAST_METERS = 0.1;
const MOST_METERS = 0.38;
const RADIANS_PER_SECOND = 24;
const NOTHING = new Vector3(0, 0, 0);

type Shard = {
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly attitude: Quaternion;
  readonly axis: Vector3;
  readonly size: Vector3;
  radiansPerSecond: number;
  secondsLeft: number;
};

const place = new Vector3();
const turn = new Quaternion();
const matrix = new Matrix4();

/** Any number from -1 to 1. */
const anyWay = (): number => Math.random() * 2 - 1;

/** A torn piece of skin, a metre wide, bent along its middle. */
const createShape = (): BufferGeometry => {
  const shape = new BufferGeometry();
  const corners = [
    [-0.5, 0, 0.1],
    [-0.1, 0.12, -0.5],
    [0.05, 0.1, 0.45],
    [0.5, 0, -0.15],
  ] as const;

  shape.setAttribute(
    "position",
    new BufferAttribute(new Float32Array(corners.flat()), 3),
  );
  shape.setIndex([0, 2, 1, 1, 2, 3]);
  shape.computeVertexNormals();

  return shape;
};

/** Bits of skin that fly off a jet as it is struck, all in one draw. */
export class Shards {
  readonly object = new InstancedMesh(
    createShape(),
    new MeshStandardMaterial({
      name: "Shards",
      color: 0x5a5d60,
      metalness: 0.5,
      roughness: 0.55,
      side: DoubleSide,
    }),
    MOST,
  );

  protected readonly _shards: readonly Shard[] = Array.from(
    { length: MOST },
    () => ({
      position: new Vector3(),
      velocity: new Vector3(),
      attitude: new Quaternion(),
      axis: new Vector3(),
      size: new Vector3(),
      radiansPerSecond: 0,
      secondsLeft: 0,
    }),
  );
  protected _next = 0;

  constructor() {
    this.object.name = "Shards";
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  /** @param at Where it was struck, in its own frame */
  tear(
    { position, attitude, velocity }: Readonly<ShownJet>,
    at: readonly [number, number, number],
    count: number,
    spreadMeters: number,
  ): void {
    for (let i = 0; i < count; i += 1) {
      const shard = this._shards[this._next]!;
      const meters =
        LEAST_METERS + (MOST_METERS - LEAST_METERS) * Math.random() ** 2;

      this._next = (this._next + 1) % MOST;
      shard.position
        .set(anyWay() * spreadMeters, 0, anyWay() * spreadMeters)
        .add(place.fromArray(at))
        .applyQuaternion(attitude)
        .add(position);
      shard.velocity
        .set(anyWay(), 0.4 + Math.random(), anyWay())
        .multiplyScalar(THROWN_METERS_PER_SECOND)
        .applyQuaternion(attitude)
        .add(velocity);
      shard.axis.set(anyWay(), anyWay(), anyWay()).normalize();
      shard.attitude.setFromAxisAngle(shard.axis, Math.random() * Math.PI);
      shard.size.set(meters, meters, meters * (0.5 + Math.random()));
      shard.radiansPerSecond = RADIANS_PER_SECOND * (0.4 + Math.random());
      shard.secondsLeft = LIVES_SECONDS * (0.6 + Math.random() * 0.4);
    }
  }

  /**
   * @param eye What is at the middle of the picture
   * @hot
   */
  follow(eye: Vector3, seconds: number): void {
    let isAny = false;

    for (let index = 0; index < MOST; index += 1) {
      const shard = this._shards[index]!;

      if (shard.secondsLeft > 0) {
        this._fly(shard, seconds);
        isAny = true;
      }
      matrix.compose(
        place.subVectors(shard.position, eye),
        shard.attitude,
        shard.secondsLeft > 0 ? shard.size : NOTHING,
      );
      this.object.setMatrixAt(index, matrix);
    }
    if (isAny || this.object.visible) {
      this.object.instanceMatrix.needsUpdate = true;
    }
    this.object.visible = isAny;
  }

  clear(): void {
    for (const shard of this._shards) shard.secondsLeft = 0;
  }

  free(): void {
    this.object.geometry.dispose();
    this.object.material.dispose();
    this.object.dispose();
  }

  /** @hot */
  protected _fly(shard: Shard, seconds: number): void {
    const { position, velocity, axis, attitude } = shard;
    const drag = (GRAVITY * velocity.length()) / FALLS_METERS_PER_SECOND ** 2;

    shard.secondsLeft -= seconds;
    velocity.y -= GRAVITY * seconds;
    velocity.multiplyScalar(1 / (1 + drag * seconds));
    position.addScaledVector(velocity, seconds);
    attitude.multiply(
      turn.setFromAxisAngle(axis, shard.radiansPerSecond * seconds),
    );
  }
}
