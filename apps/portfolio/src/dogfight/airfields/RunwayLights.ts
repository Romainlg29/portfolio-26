import {
  AdditiveBlending,
  type InstancedBufferGeometry,
  Mesh,
  type Vector3,
} from "three";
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
import { type Airfield, layOut, lengthMeters } from "./airfields";

/** Half as wide as one is seen, in radians, and never smaller than its lamp. */
const RADIANS = 0.0013;
const LAMP_METERS = 0.16;
/** They stand beside the runway, on short legs. */
const ASIDE_METERS = 1.5;
const OVER_METERS = 0.5;
/** How many mark each end. */
const END_LAMPS = 12;
/** The last of the runway is yellow, for a pilot to see it come. */
const YELLOW_METERS = 600;

/** What a lamp is, as the shader has it. */
const KIND = { edge: 0, end: 1, slope: 2 } as const;

/** Four beside the runway tell how steep the way down is: white from above each angle. */
const SLOPE = {
  alongMeters: 300,
  asideMeters: 15,
  apartMeters: 9,
  degrees: [2.5, 2.83, 3.17, 3.5],
  larger: 1.7,
} as const;

const WHITE = vec3(3, 2.6, 2);
const YELLOW = vec3(3, 1.7, 0.4);
const GREEN = vec3(0.3, 3, 0.9);
const RED = vec3(3.4, 0.3, 0.2);

/** One that is made: from the runway's middle, as the world lies. */
type Lamp = {
  place: Vector3;
  kind: (typeof KIND)[keyof typeof KIND];
  /** The way of those that it is for */
  way: Vector3;
  /** What else its kind goes by: how far along it is, or an angle */
  value: number;
};

const placeLamps = (field: Airfield, everyMeters: number): readonly Lamp[] => {
  const { long, half, ahead, placeAt } = layOut(field);
  const back = ahead.clone().negate();
  const lamps: Lamp[] = [];
  const put = (
    along: number,
    aside: number,
    lamp: Omit<Lamp, "place">,
  ): void => {
    const place = placeAt(along, aside);

    place.y += OVER_METERS;
    lamps.push({ place, ...lamp });
  };

  for (let along = 0; along <= long; along += everyMeters) {
    for (const side of [-1, 1]) {
      put(along, side * (half + ASIDE_METERS), {
        kind: KIND.edge,
        way: ahead,
        value: along,
      });
    }
  }
  for (const isFirst of [true, false]) {
    const way = isFirst ? ahead : back;
    const toAlong = (meters: number): number =>
      isFirst ? meters : long - meters;

    for (let index = 0; index < END_LAMPS; index += 1) {
      put(toAlong(-1), (index / (END_LAMPS - 1) - 0.5) * half * 2, {
        kind: KIND.end,
        way,
        value: 0,
      });
    }
    for (const [index, degrees] of SLOPE.degrees.entries()) {
      const aside = half + SLOPE.asideMeters + index * SLOPE.apartMeters;

      // To the left of those who land
      put(toAlong(SLOPE.alongMeters), isFirst ? -aside : aside, {
        kind: KIND.slope,
        way,
        value: Math.tan((degrees * Math.PI) / 180),
      });
    }
  }

  return lamps;
};

/** The lamps along one runway, each as large as a point of light is seen. */
export class RunwayLights extends Mesh<
  InstancedBufferGeometry,
  MeshBasicNodeMaterial
> {
  /** Of what they give by night */
  protected readonly _strength = uniform(1);

  /** @param everyMeters How far apart those along its edges are */
  constructor(field: Airfield, everyMeters: number) {
    const lamps = placeLamps(field, everyMeters);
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
    this._dress(lengthMeters(field));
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
    const isSlope = step(KIND.slope, look.x);

    this.material.positionNode = Fn(() => {
      const right = vec3(1, 0, 0).transformDirection(cameraWorldMatrix);
      const up = vec3(0, 1, 0).transformDirection(cameraWorldMatrix);
      const half = max(away.mul(RADIANS), LAMP_METERS).mul(
        mix(1, SLOPE.larger, isSlope),
      );

      return lamp.xyz.add(
        right.mul(corner.x).add(up.mul(corner.y)).mul(half),
      );
    })();

    const color = Fn(() => {
      const left = mix(lamp.w, float(long).sub(lamp.w), isAhead);
      const edge = mix(YELLOW, WHITE, step(YELLOW_METERS, left));
      const end = mix(RED, GREEN, isAhead);
      const isOver = step(lamp.w, toEye.y.div(ahead.max(1)));
      const slope = mix(RED, WHITE, isOver).mul(isAhead);

      return mix(mix(edge, end, isEnd), slope, isSlope);
    })();
    const soft = smoothstep(0, 1, varying(corner).length().oneMinus());

    this.material.colorNode = varying(color)
      .mul(soft)
      .mul(this._strength)
      .mul(hazeShare().oneMinus());
  }
}
