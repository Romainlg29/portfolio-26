import { resolveWaterState } from "@earthkit/water";
import { WaveSurface, type WaveSurfaceNodes } from "@earthkit/water/nodes";
import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Mesh,
  Vector2,
  type Vector3,
} from "three";
import {
  dot,
  exp,
  float,
  max,
  min,
  mix,
  normalize,
  positionWorld,
  pow,
  reflect,
  smoothstep,
  step,
  texture,
  uniform,
  vec3,
} from "three/tsl";
import {
  MeshBasicNodeMaterial,
  type Node,
  type WebGPURenderer,
} from "three/webgpu";
import {
  eyeDirection,
  skyColor,
  skyLight,
  sunLight,
  sunDirection,
  throughAir,
} from "./air";
import type { GroundShade } from "../ground";
import { SeaFrame } from "./seaFrame";
import { asWorn } from "./sight";

/**
 * To the horizon, in rings that grow: what is near needs small triangles, all
 * the more from a runway that is a few metres above it.
 */
const RINGS = 38;
const SPOKES = 72;
const FIRST_RING_METERS = 6;
const LAST_RING_METERS = 260_000;

/** The middle of the arena on the globe, as the land has it. */
const MIDDLE = { longitude: 8.665, latitude: 42.27 };

/** A fresh breeze from the west on the open Mediterranean, over a long swell. */
const WEATHER = {
  windSpeedMetersPerSecond: 7,
  windDirectionDegrees: 260,
  fetchKilometers: 200,
  temperatureCelsius: 19,
  salinityPartsPerThousand: 38,
  chlorophyllMilligramsPerCubicMeter: 0.1,
  swell: { heightMeters: 0.8, periodSeconds: 9, directionDegrees: 250 },
} as const;

/** How much the slopes of a sea vary in a wind, by Cox and Munk. */
const SLOPE_VARIANCE = 0.003 + 0.00512 * WEATHER.windSpeedMetersPerSecond;
/** Of the sun's light on the water, and of all the sky's. */
const SUN_STRENGTH = 5.2;
const SKY_STRENGTH = 1.1;
/** The most a glint is, which the exposure can take. */
const BRIGHTEST_GLINT = 2;
/** Less than all of the glint: the whole of it washes the sea out. */
const GLINT_SHARE = 0.25;
const FOAM = vec3(0.55, 0.6, 0.62);
/** Over sand and rock, where it is not deep. */
const SHALLOW = vec3(0.01, 0.15, 0.17);

/** The coast, for the water by it: the fine one in the middle, then all the island's. */
export type Coast = readonly [near: GroundShade, far: GroundShade];

/** What a device has the strength for: texels a side of the waves' cascades. */
export type SeaDetail = { waveGrid: number; framesPerStep: number };

const createDisc = (): BufferGeometry => {
  const positions = new Float32Array((RINGS * SPOKES + 1) * 3);
  const indices: number[] = [];
  const growth = (LAST_RING_METERS / FIRST_RING_METERS) ** (1 / (RINGS - 1));

  for (let ring = 0; ring < RINGS; ring += 1) {
    const radius = FIRST_RING_METERS * growth ** ring;

    for (let spoke = 0; spoke < SPOKES; spoke += 1) {
      const angle = (spoke / SPOKES) * Math.PI * 2;
      const at = 1 + ring * SPOKES + spoke;
      const next = 1 + ring * SPOKES + ((spoke + 1) % SPOKES);

      positions[at * 3] = Math.cos(angle) * radius;
      positions[at * 3 + 2] = Math.sin(angle) * radius;
      if (ring === 0) {
        indices.push(0, next, at);
      } else {
        const inner = at - SPOKES;
        const innerNext = next - SPOKES;

        indices.push(inner, next, at, inner, innerNext, next);
      }
    }
  }

  const disc = new BufferGeometry();

  disc.setAttribute("position", new BufferAttribute(positions, 3));
  disc.setIndex(indices);

  return disc;
};

/** Where the eye is over the ground. */
const eyePlace = uniform(new Vector2());

/** How near the coast is: 0 far out, and about a half where the waves break. */
const createCoast = ([near, far]: Coast): Node<"float"> => {
  const meters = positionWorld.xz.add(eyePlace).toVar();
  const read = ({ texture: shade, scale }: GroundShade) => {
    const place = meters.mul(scale).toVar();

    return {
      nearness: texture(shade, place.add(0.5)).w,
      isInside: step(max(place.x.abs(), place.y.abs()), 0.499),
    };
  };
  const [fine, coarse] = [read(near), read(far)];

  return mix(
    coarse.nearness.mul(coarse.isInside),
    fine.nearness,
    fine.isInside,
  );
};

/** The sun on the facets that lie just so, of all that the waves have. */
const createGlint = (
  normal: Node<"vec3">,
  direction: Node<"vec3">,
  variance: Node<"float">,
): Node<"float"> => {
  const towardsEye = direction.negate();
  const halfway = normalize(towardsEye.add(sunDirection));
  const tilt = max(dot(normal, halfway), 0.05).toVar();
  const squared = tilt.mul(tilt);
  const share = exp(squared.oneMinus().div(squared.mul(variance)).negate()).div(
    variance.mul(Math.PI),
  );
  const fresnel = pow(max(dot(towardsEye, halfway), 0).oneMinus(), 5)
    .mul(0.98)
    .add(0.02);

  return min(
    share
      .mul(fresnel)
      .div(max(dot(normal, towardsEye), 0.1).mul(4))
      .div(squared.mul(squared)),
    BRIGHTEST_GLINT,
  );
};

/** earthkit's waves and its water's own colour, under this page's sky. */
const createColor = (surface: WaveSurface, coast: Coast): Node<"vec3"> => {
  const [red, green, blue] = resolveWaterState(WEATHER).albedo;
  const body = vec3(red, green, blue);
  const waves: WaveSurfaceNodes = surface.createNodes();
  const slope = waves.slope.toVar();
  const direction = eyeDirection().toVar();
  // North is where the page has z go down
  const normal = normalize(vec3(slope.x.negate(), 1, slope.y)).toVar();
  const facing = max(dot(normal, direction.negate()), 0.02);
  // What the pixel is too coarse to show roughens it, and a rough sea mirrors less at a slant
  const unseen = max(
    float(SLOPE_VARIANCE).sub(waves.resolvedMeanSquareSlope),
    0.002,
  ).toVar();
  const mirrored = pow(facing.oneMinus(), 5)
    .mul(float(0.7).sub(unseen.sqrt().mul(1.4)))
    .add(0.02);
  const bounced = reflect(direction, normal).toVar();
  const sky = skyColor(vec3(bounced.x, bounced.y.abs(), bounced.z));
  const light = sunLight
    .mul(max(dot(normal, sunDirection), 0))
    .mul(SUN_STRENGTH)
    .add(skyColor(vec3(0, 1, 0)).mul(SKY_STRENGTH * Math.PI))
    .div(Math.PI);
  const nearness = createCoast(coast).toVar();
  const water = mix(
    body.mul(light),
    SHALLOW.mul(skyLight),
    smoothstep(0.12, 0.6, nearness).mul(0.8),
  );
  const surf = smoothstep(0.36, 0.6, nearness);
  // Not the waves' own foam: in this breeze it is a 300th of the sea, but the
  // one of this beta piles up until all that is near is white
  const foam = surface.patternFoam(waves.plane, surf.mul(0.8));
  const glint = createGlint(normal, direction, unseen);
  const color = mix(water, sky, mirrored).add(
    sunLight.mul(SUN_STRENGTH * GLINT_SHARE).mul(glint),
  );

  return asWorn(throughAir(mix(color, FOAM.mul(light).mul(1.6), foam)));
};

/** The sea that earthkit simulates, in this page's weather. */
const createSurface = ({ waveGrid, framesPerStep }: SeaDetail): WaveSurface => {
  const surface = new WaveSurface({
    computeGridSize: waveGrid,
    framesPerSimulationStep: framesPerStep,
    seed: 7,
  });
  const { whitecapCoverage } = resolveWaterState(WEATHER);

  surface.setSeaState(WEATHER);
  surface.setWind(
    WEATHER.windSpeedMetersPerSecond,
    WEATHER.windDirectionDegrees,
  );
  surface.setWhitecapCoverage(whitecapCoverage);
  surface.setSurfaceMeanSquareSlope(SLOPE_VARIANCE);

  return surface;
};

/** The sea, always under the eye: it is the waves that go by. */
export class Sea extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  protected readonly _surface: WaveSurface;
  protected readonly _frame = new SeaFrame(MIDDLE.longitude, MIDDLE.latitude);

  constructor(coast: Coast, detail: SeaDetail) {
    const surface = createSurface(detail);
    const material = new MeshBasicNodeMaterial({ fog: false });

    material.colorNode = createColor(surface, coast);
    super(createDisc(), material);
    this._surface = surface;
    this.frustumCulled = false;
    // After the land that hides it
    this.renderOrder = 0.6;
  }

  /**
   * Puts it under the eye, and moves its waves on.
   * @hot
   */
  follow(
    eye: Vector3,
    seconds: number,
    camera: Camera,
    renderer: WebGPURenderer,
  ): void {
    this.position.y = -Math.max(eye.y, 1);
    eyePlace.value.set(eye.x, eye.z);
    this._frame.follow(eye);
    this._surface.update(seconds, camera, this._frame, renderer);
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._surface.dispose();
  }
}
