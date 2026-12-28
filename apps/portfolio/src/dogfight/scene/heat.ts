import {
  DoubleSide,
  type InstancedMesh,
  Matrix4,
  type Mesh,
  type Object3D,
} from "three";
import {
  mix,
  normalWorld,
  positionViewDirection,
  normalView,
  positionWorld,
  smoothstep,
  uniform,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hazeShare } from "./air";
import { asWorn, glowing } from "./sight";

/** Along the jet, in metres: aft of the first it warms, up to its nozzles. */
const ENGINES_FROM = 1.5;
const NOZZLES_AT = 7;
/** Its nose and what else meets the wind first. */
const NOSE_FROM = -4;
const NOSE_AT = -9;

/** The skin in the wind, warmest where it turns to the eye. */
const SKIN = 0.75;
const FACING = 0.6;
const FRICTION = 0.5;
/** The metal round an engine that idles, and round one in full reheat. */
const IDLE = 0.5;
const FULL = 3.2;
const FULL_THROTTLE = 1.1;
/** The haze hides warmth too, but not as much as it does light. */
const HAZE_SHARE = 0.6;

/**
 * What a jet is drawn with in the thermal picture: how warm each part of it is,
 * by where it is. One for all of its materials, whose paint a camera of warmth
 * has no use for.
 */
export class HeatMaterial extends MeshBasicNodeMaterial {
  protected readonly _toJet = uniform(new Matrix4());
  protected readonly _throttle = uniform(0);

  constructor() {
    super({ fog: false, side: DoubleSide });
    this.name = "Heat";

    const along = this._toJet.mul(vec4(positionWorld, 1)).z;
    const facing = normalView.dot(positionViewDirection).abs();
    const engines = smoothstep(ENGINES_FROM, NOZZLES_AT, along)
      .pow(2)
      .mul(mix(IDLE, FULL, this._throttle.mul(this._throttle)));
    const nose = smoothstep(NOSE_FROM, NOSE_AT, along).mul(FRICTION);
    // The sun is on its back, and warm ground is under it
    const lit = normalWorld.y.abs().mul(0.08);
    const warmth = facing.mul(FACING).add(SKIN).add(engines).add(nose).add(lit);

    this.colorNode = asWorn(
      glowing(warmth.mul(hazeShare().mul(HAZE_SHARE).oneMinus())),
    );
  }

  /**
   * @param jet What its parts hang from, which is where it is to be drawn
   * @param throttle Up to 1 for dry thrust, and past it with reheat
   * @hot
   */
  follow(jet: Object3D, throttle: number): void {
    this._toJet.value.copy(jet.matrixWorld).invert();
    this._throttle.value = Math.min(throttle / FULL_THROTTLE, 1);
  }
}

const isDrawn = (node: Object3D): node is Mesh | InstancedMesh =>
  "isMesh" in node && "material" in node;

/**
 * Draws all under a node by its warmth.
 * @returns How to put everything back
 */
export const wearHeat = (
  root: Object3D,
  material: HeatMaterial,
): (() => void) => {
  const back: (() => void)[] = [];

  root.traverse((node) => {
    if (!isDrawn(node)) return;

    const { material: own } = node;

    // Glass lets no warmth through, and is as solid as the rest
    if ([own].flat().some(({ depthWrite }) => !depthWrite)) return;

    node.material = material;
    back.push(() => void (node.material = own));
  });

  return () => {
    for (const putBack of back) putBack();
  };
};
