import {
  BufferAttribute,
  BufferGeometry,
  type DataTexture,
  type Texture,
  Mesh,
  Vector2,
  type Vector3,
} from "three";
import {
  dot,
  max,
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
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import {
  eyeDirection,
  skyColor,
  sunLight,
  sunDirection,
  throughAir,
  towardsSun,
} from "./air";
import type { HeightSquare } from "../ground";
import { shadeScaleOf } from "../ground/shade";
import { createWaveTexture } from "./waves";

/** To the horizon, in rings that grow: what is near needs small triangles. */
const RINGS = 30;
const SPOKES = 72;
const FIRST_RING_METERS = 60;
const LAST_RING_METERS = 260_000;

/** The same waves three times over, which hides that they repeat. */
const LAYERS = [
  { meters: 61, slope: 0.32, driftX: 2.1, driftZ: 1.3 },
  { meters: 397, slope: 0.26, driftX: 4.2, driftZ: 3.1 },
  { meters: 2903, slope: 0.2, driftX: 8, driftZ: -3 },
] as const;

const DEEP = vec3(0.004, 0.022, 0.042);
/** What comes back up of the light that went in. */
const SCATTERED = vec3(0.006, 0.05, 0.062);
const FOAM = vec3(0.55, 0.6, 0.62);
/** Over sand and rock, where it is not deep. */
const SHALLOW = vec3(0.01, 0.15, 0.17);

/** The coast, for the water by it. */
export type Coast = { shade: Texture; square: HeightSquare };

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

/** Where the eye is over each layer, in tiles, so no number grows large. */
const places = LAYERS.map(() => uniform(new Vector2()));

/** Where the eye is over the ground. */
const eyePlace = uniform(new Vector2());

/** How near the coast is: 0 far out, and about a half where the waves break. */
const createCoast = ({ shade, square }: Coast): Node<"float"> => {
  const { scale, offset } = shadeScaleOf(square);
  const place = positionWorld.xz.add(eyePlace).mul(scale).toVar();
  const isInside = step(max(place.x.abs(), place.y.abs()), 0.499);

  return texture(shade, place.add(offset)).w.mul(isInside);
};

const createColor = (waves: DataTexture, coast: Coast): Node<"vec3"> => {
  const direction = eyeDirection().toVar();
  let slopes: Node<"vec3"> = vec3(0);

  for (const [index, { meters, slope }] of LAYERS.entries()) {
    const read = texture(
      waves,
      positionWorld.xz.div(meters).add(places[index]!),
    );

    slopes = slopes.add(read.xyz.mul(2).sub(1).mul(slope));
  }

  const slopesHere = slopes.toVar();
  const normal = normalize(
    vec3(slopesHere.x.negate(), 1, slopesHere.y.negate()),
  ).toVar();
  const facing = max(dot(normal, direction.negate()), 0.02);
  const mirrored = pow(facing.oneMinus(), 5).mul(0.9).add(0.02);
  const bounced = reflect(direction, normal).toVar();
  const sky = skyColor(vec3(bounced.x, bounced.y.abs(), bounced.z));
  const glitter = pow(towardsSun(bounced), 220)
    .mul(9)
    .add(pow(towardsSun(bounced), 24).mul(0.5));
  const lit = max(dot(normal, sunDirection), 0);
  const nearness = createCoast(coast).toVar();
  const deep = mix(DEEP, SCATTERED, lit.mul(slopesHere.z.add(0.6)));
  const water = mix(deep, SHALLOW, smoothstep(0.12, 0.6, nearness).mul(0.8));
  const surf = smoothstep(0.36, 0.6, nearness.add(slopesHere.z.mul(0.12)));
  const foam = smoothstep(0.34, 0.6, slopesHere.z).add(surf.mul(0.7));

  return throughAir(
    mix(water, sky, mirrored)
      .add(sunLight.mul(glitter).mul(mirrored.add(0.05)))
      .add(FOAM.mul(foam).mul(0.5)),
  );
};

const fraction = (value: number): number => value - Math.floor(value);

/** The sea, always under the eye: it is the waves that go by. */
export class Sea extends Mesh<BufferGeometry, MeshBasicNodeMaterial> {
  protected readonly _waves: DataTexture;
  protected _seconds = 0;

  constructor(coast: Coast) {
    const waves = createWaveTexture();
    const material = new MeshBasicNodeMaterial({ fog: false });

    material.colorNode = createColor(waves, coast);
    super(createDisc(), material);
    this._waves = waves;
    this.frustumCulled = false;
    // After the land that hides it
    this.renderOrder = 0.6;
  }

  /**
   * Puts it under the eye.
   * @hot
   */
  follow(eye: Vector3, seconds: number): void {
    this._seconds += seconds;
    this.position.y = -Math.max(eye.y, 1);
    eyePlace.value.set(eye.x, eye.z);

    for (let i = 0; i < LAYERS.length; i += 1) {
      const { meters, driftX, driftZ } = LAYERS[i]!;

      places[i]!.value.set(
        fraction((eye.x - driftX * this._seconds) / meters),
        fraction((eye.z - driftZ * this._seconds) / meters),
      );
    }
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._waves.dispose();
  }
}
