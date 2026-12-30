import { Quaternion, Vector3 } from "three";
import type { LoosePieceName } from "./pieces";
import type { ShownJet } from "./ShownFight";
import { type GroundHeight, hasHitGround } from "./wreckOf";

const GRAVITY = 9.80665;
/** How far over the ground the middle of what lies there is. */
const LIES_METERS = 0.6;
const LIES_ROLLED_RADIANS = 0.14;
/** Off a jet that hit the ground: what flew on, and how fast it goes up. */
const BOUNCES_PACE = 0.3;
const BOUNCES_UP_METERS_PER_SECOND = 26;

const FORWARD = new Vector3(0, 0, -1);
const UP = new Vector3(0, 1, 0);

const NOTHING: ReadonlySet<LoosePieceName> = new Set();

const thrown = new Vector3();
const turn = new Quaternion();

type Kind = Readonly<{
  /** Its middle, in the jet's own frame, metres */
  middle: Vector3;
  /** What it turns round, in its own frame */
  axis: Vector3;
  radiansPerSecond: number;
  /** How fast it falls once the air holds it: a flat piece is soon slow */
  fallsMetersPerSecond: number;
  /** How it leaves the jet, in the jet's own frame */
  thrownMetersPerSecond: Vector3;
  /** How it burns once the jet blew up, up to 1, and for how long */
  fire: number;
  burnsSeconds: number;
}>;

const wing = (side: number): Kind => ({
  middle: new Vector3(4.7 * side, -0.15, 4.6),
  // Its tip goes up and over, and back
  axis: new Vector3(0.45, 0.25 * side, side).normalize(),
  radiansPerSecond: 5.5,
  fallsMetersPerSecond: 55,
  thrownMetersPerSecond: new Vector3(4.5 * side, 9, 0),
  fire: 0.7,
  burnsSeconds: 4,
});

/** A small and flat piece, which flutters: the air has it at once. */
const panel = (
  middle: readonly [number, number, number],
  radiansPerSecond: number,
  fallsMetersPerSecond: number,
): Kind => {
  const side = Math.sign(middle[0]);

  return {
    middle: new Vector3(...middle),
    axis: new Vector3(1, 0.35 * side, 0.6 * side).normalize(),
    radiansPerSecond,
    fallsMetersPerSecond,
    thrownMetersPerSecond: new Vector3(3 * side, 6, 0),
    fire: 0,
    burnsSeconds: 1,
  };
};

const kinds = {
  /** The engines and the tanks: what burns, all the way down */
  body: {
    middle: new Vector3(0, 0, 2.4),
    axis: new Vector3(0.75, 0.2, 0.62).normalize(),
    radiansPerSecond: 1.5,
    fallsMetersPerSecond: 150,
    thrownMetersPerSecond: new Vector3(),
    fire: 1,
    burnsSeconds: 70,
  },
  nose: {
    middle: new Vector3(0, 0, -5.2),
    axis: new Vector3(1, 0.3, 0.2).normalize(),
    radiansPerSecond: 3.2,
    fallsMetersPerSecond: 110,
    thrownMetersPerSecond: new Vector3(3, 7, -12),
    fire: 0.4,
    burnsSeconds: 5,
  },
  leftWing: wing(-1),
  rightWing: wing(1),
  leftTip: panel([-5.7, -0.15, 4.9], 7.5, 38),
  rightTip: panel([5.7, -0.15, 4.9], 7.5, 38),
  leftEdge: panel([-4.1, -0.1, 1.9], 9, 34),
  rightEdge: panel([4.1, -0.1, 1.9], 9, 34),
  leftElevon: panel([-4.5, -0.1, 5.5], 11, 28),
  rightElevon: panel([4.5, -0.1, 5.5], 11, 28),
  leftInnerElevon: panel([-2.8, -0.05, 6.4], 10, 30),
  rightInnerElevon: panel([2.8, -0.05, 6.4], 10, 30),
  leftRudder: panel([-5.9, -0.15, 5.6], 13, 26),
  rightRudder: panel([5.9, -0.15, 5.6], 13, 26),
  radome: {
    middle: new Vector3(0, -0.05, -8.1),
    axis: new Vector3(1, 0.4, 0.1).normalize(),
    radiansPerSecond: 8,
    fallsMetersPerSecond: 50,
    thrownMetersPerSecond: new Vector3(1.5, 9, -4),
    fire: 0,
    burnsSeconds: 1,
  },
} as const satisfies Record<LoosePieceName | "body" | "nose", Kind>;

export type PieceName = keyof typeof kinds;

export const PIECES = Object.keys(kinds) as readonly PieceName[];

/** Where the middle of a piece is, in the jet's own frame. */
export const middleOf = (name: PieceName): Vector3 => kinds[name].middle;

/** A piece of a jet on its way down, until the ground or the sea has it. */
export class Falling {
  readonly name: PieceName;
  /** Of its middle, in the world */
  readonly position = new Vector3();
  readonly attitude = new Quaternion();
  readonly velocity = new Vector3();
  /** Whether there is anything to see of it */
  isThere = false;
  /** Whether it lies on the ground */
  isLying = false;
  /** What the jet had lost already as this left it, which it lacks too */
  lacks: ReadonlySet<LoosePieceName> = NOTHING;

  protected readonly _kind: Kind;
  protected _isAlight = false;
  protected _seconds = 0;

  constructor(name: PieceName) {
    this.name = name;
    this._kind = kinds[name];
  }

  /** How it burns, from 0 to 1. */
  get fire(): number {
    const { fire, burnsSeconds } = this._kind;

    return this.isThere && this._isAlight
      ? fire * Math.max(1 - this._seconds / burnsSeconds, 0)
      : 0;
  }

  /**
   * Has it leave a jet, from where it was.
   * @param isAlight Whether the jet blew up, and not only lost it
   */
  breakOff(
    { position, attitude, velocity }: Readonly<ShownJet>,
    isAlight: boolean,
  ): void {
    const { middle, thrownMetersPerSecond } = this._kind;

    this.position.copy(middle).applyQuaternion(attitude).add(position);
    this.attitude.copy(attitude);
    this.velocity
      .copy(velocity)
      .add(thrown.copy(thrownMetersPerSecond).applyQuaternion(attitude));
    this.isThere = true;
    this.isLying = false;
    this._isAlight = isAlight;
    this._seconds = 0;
  }

  /**
   * Has it leave a jet that blows up. If that is on the ground, the body stays
   * there, and the rest is thrown on.
   */
  blowOff(jet: Readonly<ShownJet>, groundHeight: GroundHeight): void {
    this.breakOff(jet, true);
    if (!hasHitGround(jet, groundHeight)) return;

    const { position, velocity } = this;

    position.y = groundHeight(position.x, position.z) + LIES_METERS;
    if (this.name === "body") {
      velocity.set(0, 0, 0);

      return;
    }
    velocity.multiplyScalar(BOUNCES_PACE);
    velocity.y = BOUNCES_UP_METERS_PER_SECOND;
  }

  /** It is as if it had never been. */
  vanish(): void {
    this.isThere = false;
  }

  /**
   * @returns Whether it came down just now
   * @hot
   */
  advance(seconds: number, groundHeight: GroundHeight): boolean {
    if (!this.isThere || seconds <= 0) return false;

    this._seconds += seconds;
    if (this.isLying) return false;

    const { position, velocity } = this;
    const { axis, radiansPerSecond, fallsMetersPerSecond } = this._kind;
    const drag = (GRAVITY * velocity.length()) / fallsMetersPerSecond ** 2;

    velocity.y -= GRAVITY * seconds;
    velocity.multiplyScalar(1 / (1 + drag * seconds));
    position.addScaledVector(velocity, seconds);
    this.attitude.multiply(
      turn.setFromAxisAngle(axis, radiansPerSecond * seconds),
    );

    const groundMeters = groundHeight(position.x, position.z);

    if (position.y > groundMeters + LIES_METERS || velocity.y > 0) return false;

    this._land(groundMeters);

    return true;
  }

  /** @hot */
  protected _land(groundMeters: number): void {
    this.position.y = groundMeters + LIES_METERS;
    this.velocity.set(0, 0, 0);
    this._seconds = 0;
    // The sea closes over it
    this.isThere = groundMeters > 0;
    this.isLying = this.isThere;

    // Flat, the way that it came
    thrown.copy(FORWARD).applyQuaternion(this.attitude);
    this.attitude
      .setFromAxisAngle(UP, Math.atan2(-thrown.x, -thrown.z))
      .multiply(turn.setFromAxisAngle(FORWARD, LIES_ROLLED_RADIANS));
  }
}
