import {
  Bone,
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  MathUtils,
  Matrix4,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Uint8BufferAttribute,
  Vector3,
  type Vector3Tuple,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type GloveSide = "left" | "right";

/** Ready to point, with its first finger out, or closed round a lever. */
export type GlovePose = "point" | "hold";

type Finger = {
  /** Where it leaves the palm, metres: of the right hand */
  knuckle: Vector3Tuple;
  /** Of its three parts, from the palm on */
  lengths: Vector3Tuple;
  radius: number;
};

/**
 * The right hand, held as round an upright stick: the fingers go along -z and
 * close to the left, the thumb is on top, and the stick's middle is the origin,
 * as it is of the headset's own grips.
 */
const FIRST: Finger = {
  knuckle: [0.03, 0.03, -0.022],
  lengths: [0.042, 0.026, 0.02],
  radius: 0.0088,
};
const FINGERS: readonly Finger[] = [
  FIRST,
  {
    knuckle: [0.031, 0.01, -0.026],
    lengths: [0.046, 0.029, 0.021],
    radius: 0.009,
  },
  {
    knuckle: [0.03, -0.01, -0.022],
    lengths: [0.042, 0.027, 0.021],
    radius: 0.0086,
  },
  {
    knuckle: [0.028, -0.029, -0.014],
    lengths: [0.033, 0.021, 0.018],
    radius: 0.0078,
  },
];
const THUMB: Finger = {
  knuckle: [0.022, 0.034, 0.03],
  lengths: [0.036, 0.03, 0.024],
  radius: 0.0098,
};
const JOINTS = 3;

/** How far each part of a finger bends when it is closed, radians. */
const CLOSED: Vector3Tuple = [1.15, 1.5, 0.95];
/** How closed the fingers are, the first one apart, and the thumb. */
const POSES: Readonly<
  Record<GlovePose, { first: number; rest: number; thumb: number }>
> = {
  point: { first: 0.03, rest: 0.8, thumb: 0.55 },
  hold: { first: 0.5, rest: 0.92, thumb: 0.8 },
};
/** A pulled trigger closes the first finger by as much more. */
const TRIGGER_CLOSES = 0.3;
const THUMB_LIES = { up: 0.42, inward: 0.25 } as const;
const THUMB_CLOSES: Vector3Tuple = [0.55, 0.5, 0.45];
/** How fast it goes from one pose to the other. */
const CLOSES_A_SECOND = 14;

const CLOTH = new Color(0x6c7258);
const LEATHER = new Color(0x3a3d3a);

/** Paints a part, and ties it to one joint. */
const tie = (
  geometry: BufferGeometry,
  joint: number,
  color: Color,
): BufferGeometry => {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  const { count } = flat.attributes.position!;
  const colors = new Float32Array(count * 3);
  const joints = new Uint8Array(count * 4);
  const weights = new Float32Array(count * 4);

  for (let i = 0; i < count; i += 1) {
    color.toArray(colors, i * 3);
    joints[i * 4] = joint;
    weights[i * 4] = 1;
  }
  flat.setAttribute("color", new Float32BufferAttribute(colors, 3));
  flat.setAttribute("skinIndex", new Uint8BufferAttribute(joints, 4));
  flat.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));

  return flat;
};

/** One part of a finger, along -z from its joint. */
const createPart = (length: number, radius: number): BufferGeometry =>
  new CapsuleGeometry(radius, length, 5, 12)
    .rotateX(Math.PI / 2)
    .translate(0, 0, -length / 2);

const mirror = ([x, y, z]: Vector3Tuple, side: GloveSide): Vector3Tuple => [
  side === "right" ? x : -x,
  y,
  z,
];

/** The palm and the cuff, which bend nowhere. */
const createPalm = (side: GloveSide): BufferGeometry[] => [
  tie(
    new RoundedBoxGeometry(0.03, 0.086, 0.09, 4, 0.0135).translate(
      ...mirror([0.03, 0, 0.022], side),
    ),
    0,
    CLOTH,
  ),
  tie(
    new RoundedBoxGeometry(0.012, 0.07, 0.07, 3, 0.006).translate(
      ...mirror([0.017, 0, 0.022], side),
    ),
    0,
    LEATHER,
  ),
  tie(
    new CylinderGeometry(0.028, 0.036, 0.085, 20)
      .rotateX(-Math.PI / 2)
      .scale(0.85, 1, 1)
      .translate(...mirror([0.028, 0, 0.1], side)),
    0,
    LEATHER,
  ),
];

const nextJoint = (before: Bone, place: Vector3Tuple): Bone => {
  const joint = new Bone();

  joint.position.set(...place);
  before.add(joint);

  return joint;
};

/**
 * A pilot's glove, for the wearer to see where their hand is. It is one draw:
 * each part of a finger is tied to a joint of its own.
 */
export class Glove extends Group {
  readonly side: GloveSide;
  /** Where the first finger ends as it points, in the glove's frame */
  readonly tip: Vector3;
  protected readonly _mesh: SkinnedMesh<BufferGeometry, MeshStandardMaterial>;
  /** By finger, the thumb last, then by joint */
  protected readonly _joints: Bone[][] = [];
  protected _first: number = POSES.point.first;
  protected _rest: number = POSES.point.rest;
  protected _thumb: number = POSES.point.thumb;

  constructor(side: GloveSide) {
    super();
    this.side = side;

    const root = new Bone();
    const bones = [root];
    const parts = createPalm(side);

    for (const { knuckle, lengths, radius } of [...FINGERS, THUMB]) {
      const finger: Bone[] = [];
      let before = root;

      for (let part = 0; part < JOINTS; part += 1) {
        before = nextJoint(
          before,
          part === 0 ? mirror(knuckle, side) : [0, 0, -lengths[part - 1]!],
        );
        parts.push(
          tie(
            createPart(lengths[part]!, radius * (1 - part * 0.06)),
            bones.length,
            part === JOINTS - 1 ? LEATHER : CLOTH,
          ),
        );
        bones.push(before);
        finger.push(before);
      }
      this._joints.push(finger);
    }

    this._mesh = new SkinnedMesh(
      mergeGeometries(parts),
      new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    );
    // Its bounds would be those of an open hand
    this._mesh.frustumCulled = false;
    this._mesh.add(root);
    this._mesh.bind(
      // Each part lies in its own joint's frame already
      new Skeleton(
        bones,
        bones.map(() => new Matrix4()),
      ),
      new Matrix4(),
    );
    this.add(this._mesh);
    this.tip = this._findTip();
    this._bend();
  }

  /**
   * Closes the fingers, a little more in each frame.
   * @param trigger How far it is pulled, 0 to 1
   * @hot
   */
  close(pose: GlovePose, trigger: number, seconds: number): void {
    const { first, rest, thumb } = POSES[pose];
    const share = Math.min(1, seconds * CLOSES_A_SECOND);
    const pulled = pose === "hold" ? first + trigger * TRIGGER_CLOSES : first;

    this._first += (pulled - this._first) * share;
    this._rest += (rest - this._rest) * share;
    this._thumb += (thumb - this._thumb) * share;
    this._bend();
  }

  override dispose(): void {
    this._mesh.geometry.dispose();
    this._mesh.material.dispose();
    this._mesh.skeleton.dispose();
  }

  protected _findTip(): Vector3 {
    const { knuckle, lengths, radius } = FIRST;
    const [x, y, z] = mirror(knuckle, this.side);

    return new Vector3(
      x,
      y,
      z - lengths.reduce((sum, length) => sum + length) - radius,
    );
  }

  /** @hot */
  protected _bend(): void {
    // The right hand closes to the left, and the left one to the right
    const inward = this.side === "right" ? 1 : -1;

    for (let index = 0; index < FINGERS.length; index += 1) {
      const share = index === 0 ? this._first : this._rest;

      for (let part = 0; part < JOINTS; part += 1) {
        this._joints[index]![part]!.rotation.y = inward * CLOSED[part]! * share;
      }
    }

    const thumb = this._joints[FINGERS.length]!;

    for (let part = 0; part < JOINTS; part += 1) {
      thumb[part]!.rotation.y = inward * THUMB_CLOSES[part]! * this._thumb;
    }
    thumb[0]!.rotation.x = MathUtils.lerp(THUMB_LIES.up, 0.1, this._thumb);
    thumb[0]!.rotation.y += inward * THUMB_LIES.inward;
  }
}
