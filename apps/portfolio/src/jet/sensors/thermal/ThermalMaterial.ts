import { DoubleSide, Vector3 } from "three";
import {
  cross,
  dFdx,
  dFdy,
  float,
  mix,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";

/** Where the jet has its infrared: `SNS_IRST_C`, ahead of the canopy. */
export const EYE = new Vector3(0, 0.75, -6.7);

/** What the sensor makes black, and how much warmer is half way to white. */
const COLDEST_KELVINS = 283.5;
const HALF_KELVINS = 10;
/** Warm air goes up. */
const KELVINS_A_METER = 0.22;
const FLOOR_METERS = -2.4;
/** The lamp over the desk warms what is under it. */
const LAMP_AT = vec3(-5, 2.5, -16.4);
const LAMP_KELVINS = 26;

const SHINY = 0.62;

/** The way a face looks, from its slope alone: nothing here has normals. */
const faceNormal = (): Node<"vec3"> =>
  cross(dFdx(positionWorld), dFdy(positionWorld)).normalize();

/**
 * A mesh as an infrared camera has it: how warm it is, and never how it is
 * lit. A face seen from its side shows the cold room it mirrors.
 */
export class ThermalMaterial extends MeshBasicNodeMaterial {
  constructor(kelvins: number) {
    super({ side: DoubleSide });
    this.name = "Thermal";
    // A mesh may have a colour of its own, which is paint and not heat
    this.vertexColors = false;

    const own = uniform(kelvins);
    const normal = faceNormal();
    const toLamp = LAMP_AT.sub(positionWorld);
    const facing = normal.dot(toLamp.normalize()).abs();
    const lamp = facing
      .mul(LAMP_KELVINS)
      .div(toLamp.dot(toLamp).mul(0.32).add(1));
    const height = positionWorld.y.sub(FLOOR_METERS).mul(KELVINS_A_METER);
    // What looks up or down gives its heat to the night outside, or the floor
    const slope = normal.y.abs().mul(-1.6).add(normal.x.abs().mul(1.5));
    const warmth = own.add(lamp).add(height).add(slope).sub(COLDEST_KELVINS);
    const view = positionWorld.sub(uniform(EYE)).normalize();
    const flatness = smoothstep(0, 0.45, normal.dot(view).abs());
    const seen = warmth.max(0).mul(mix(float(SHINY), float(1), flatness));
    const signal = seen.div(seen.add(HALF_KELVINS));

    this.colorNode = vec4(vec3(signal), 1);
  }
}
