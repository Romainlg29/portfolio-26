import {
  type Bone,
  Group,
  Matrix4,
  Quaternion,
  SkinnedMesh,
  Vector3,
} from "three";
import { GloveMaterial } from "./GloveMaterial";
import { createBones, type GloveShape, loadGlove } from "./gloveModel";
import { BEND_SIZE, type GlovePose, POSE_SIZE, POSES } from "./glovePoses";

export type GloveSide = "left" | "right";

/** Of the right hand, metres: where the first finger ends as it points. */
const TIP = [0.027, 0.01, -0.121] as const;
/** And where it and the thumb meet as they close on a switch. */
const PINCH = [-0.0364, 0.0105, -0.0436] as const;
/** A pulled trigger closes the first finger by as much more, by its joints. */
const TRIGGER_CLOSES = [0.12, 0.18, 0.35] as const;
/** How fast it goes from one pose to the other. */
const CLOSES_A_SECOND = 14;
const FIRST_FINGER = BEND_SIZE;

const DOWN = new Vector3(1, 0, 0);
const ASIDE = new Vector3(0, 1, 0);
const bent = new Quaternion();

const mirror = (
  [x, y, z]: readonly [number, number, number],
  side: GloveSide,
): Vector3 => new Vector3(side === "right" ? x : -x, y, z);

type Joint = { bone: Bone; lying: Quaternion };

/**
 * A flyer's glove, for the wearer to see where their hand is and what it does.
 * It is held as round an upright stick, whose middle is the origin, as it is of
 * the headset's own grips: the fingers go along -z, and the thumb is on top.
 * Its shape is a file's, and there is nothing to see before that has come.
 */
export class Glove extends Group {
  readonly side: GloveSide;
  /** Where the first finger ends as it points, in the glove's frame */
  readonly tip: Vector3;
  /** Where the finger and the thumb meet */
  readonly pinch: Vector3;
  protected readonly _inside = new Group();
  protected readonly _material = new GloveMaterial();
  protected readonly _pose = POSES.rest.slice();
  /** By finger, three each */
  protected _joints: readonly Joint[] = [];
  protected _mesh: SkinnedMesh | null = null;
  protected _isDisposed = false;

  constructor(side: GloveSide) {
    super();
    this.side = side;
    this.tip = mirror(TIP, side);
    this.pinch = mirror(PINCH, side);
    // The file has the fingers along -y
    this._inside.rotation.x = Math.PI / 2;
    this.scale.x = side === "right" ? 1 : -1;
    this.add(this._inside);
    void this._load();
  }

  /**
   * Closes the fingers, a little more in each frame.
   * @param trigger How far it is pulled, 0 to 1
   * @hot
   */
  close(name: GlovePose, trigger: number, seconds: number): void {
    const { _pose: pose } = this;
    const next = POSES[name];
    const share = Math.min(1, seconds * CLOSES_A_SECOND);

    for (let i = 0; i < POSE_SIZE; i += 1) {
      const joint = i - FIRST_FINGER;
      const pulled =
        name === "hold" ? (TRIGGER_CLOSES[joint] ?? 0) * trigger : 0;

      pose[i] = pose[i]! + (next[i]! + pulled - pose[i]!) * share;
    }
    this._bend();
  }

  override dispose(): void {
    this._isDisposed = true;
    this._material.dispose();
    this._mesh?.skeleton.dispose();
  }

  protected async _load(): Promise<void> {
    const shape = await loadGlove();

    if (!this._isDisposed) this._wear(shape);
  }

  protected _wear(shape: GloveShape): void {
    const { root, skeleton, fingers } = createBones(shape);
    const mesh = new SkinnedMesh(shape.geometry, this._material);

    this._joints = fingers.flat().map((bone) => ({
      bone,
      lying: bone.quaternion.clone(),
    }));
    // Its bounds would be those of an open hand
    mesh.frustumCulled = false;
    mesh.add(root);
    mesh.bind(skeleton, new Matrix4());
    this._mesh = mesh;
    this._inside.add(mesh);
    this._bend();
  }

  /** @hot */
  protected _bend(): void {
    const { _pose: pose, _joints: joints } = this;

    for (let index = 0; index < joints.length; index += 1) {
      const { bone, lying } = joints[index]!;
      const part = index % 3;
      const first = ((index - part) / 3) * BEND_SIZE;

      bone.quaternion.copy(lying);
      if (part === 0) {
        bent.setFromAxisAngle(ASIDE, pose[first + BEND_SIZE - 1]!);
        bone.quaternion.multiply(bent);
      }
      bent.setFromAxisAngle(DOWN, -pose[first + part]!);
      bone.quaternion.multiply(bent);
    }
  }
}
