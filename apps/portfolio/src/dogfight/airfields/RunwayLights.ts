import { AdditiveBlending, type InstancedBufferGeometry, Mesh } from "three";
import {
  attribute,
  cameraPosition,
  cameraWorldMatrix,
  float,
  Fn,
  max,
  mix,
  modelWorldMatrix,
  positionGeometry,
  smoothstep,
  step,
  uniform,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hazeShare } from "../scene/air";
import { addNumbers, createQuads } from "../scene/quads";
import { KIND, type Lamp, SLOPE } from "./lamps";

/** Half as wide as one is seen, in radians, and never smaller than its lamp. */
const RADIANS = 0.0026;
const LAMP_METERS = 0.16;
/** The last of the runway is yellow, for a pilot to see it come. */
const YELLOW_METERS = 600;

const WHITE = vec3(3, 2.6, 2);
const YELLOW = vec3(3, 1.7, 0.4);
const GREEN = vec3(0.3, 3, 0.9);
const RED = vec3(3.4, 0.3, 0.2);
const BLUE = vec3(0.25, 0.6, 3.4);

/** The lamps of one airfield, each as large as a point of light is seen. */
export class RunwayLights extends Mesh<
  InstancedBufferGeometry,
  MeshBasicNodeMaterial
> {
  /** Of what they give by night */
  protected readonly _strength = uniform(1);

  /** @param long How long the runway is, in metres */
  constructor(lamps: readonly Lamp[], long: number) {
    const geometry = createQuads(lamps.length);
    const places = addNumbers(geometry, "lamp", lamps.length);
    const looks = addNumbers(geometry, "look", lamps.length);

    for (const [index, { place, kind, way, value }] of lamps.entries()) {
      places.setXYZW(index, place.x, place.y, place.z, value);
      looks.setXYZW(index, kind, way.x, way.z, 0);
    }
    super(
      geometry,
      new MeshBasicNodeMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: AdditiveBlending,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 3;
    this._dress(long);
  }

  /** @param strength Of what they give by night: hardly any is seen by day */
  shine(strength: number): void {
    this._strength.value = strength;
  }

  free(): void {
    this.geometry.dispose();
    this.material.dispose();
  }

  protected _dress(long: number): void {
    const lamp = attribute<"vec4">("lamp", "vec4");
    const look = attribute<"vec4">("look", "vec4");
    const corner = positionGeometry.xy;
    // It is never turned: only its middle is somewhere
    const place = modelWorldMatrix.mul(vec4(lamp.xyz, 1)).xyz;
    const toEye = cameraPosition.sub(place);
    const away = toEye.length();
    /** How far the lamp is still ahead of an eye that goes its way */
    const ahead = toEye.x.mul(look.y).add(toEye.z.mul(look.z)).negate();
    const isAhead = step(0, ahead);
    const isEnd = step(KIND.end, look.x);
    const isTaxi = step(KIND.taxi, look.x);
    const isFlood = step(KIND.flood, look.x);
    const isSlope = step(KIND.slope, look.x).mul(isTaxi.oneMinus());

    this.material.positionNode = Fn(() => {
      const right = vec3(1, 0, 0).transformDirection(cameraWorldMatrix);
      const up = vec3(0, 1, 0).transformDirection(cameraWorldMatrix);
      const half = max(away.mul(RADIANS), LAMP_METERS).mul(
        mix(1, SLOPE.larger, isSlope.add(isFlood)),
      );

      return lamp.xyz.add(right.mul(corner.x).add(up.mul(corner.y)).mul(half));
    })();

    const color = Fn(() => {
      const left = mix(lamp.w, float(long).sub(lamp.w), isAhead);
      const edge = mix(YELLOW, WHITE, step(YELLOW_METERS, left));
      const end = mix(RED, GREEN, isAhead);
      const isOver = step(lamp.w, toEye.y.div(ahead.max(1)));
      const slope = mix(RED, WHITE, isOver).mul(isAhead);

      const beside = mix(BLUE, WHITE, isFlood);

      return mix(mix(mix(edge, end, isEnd), slope, isSlope), beside, isTaxi);
    })();
    const soft = smoothstep(0, 1, varying(corner).length().oneMinus());

    this.material.colorNode = varying(color)
      .mul(soft)
      .mul(this._strength)
      .mul(hazeShare().oneMinus());
  }
}
