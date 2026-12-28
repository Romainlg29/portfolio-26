import {
  type DataTexture,
  type InstancedBufferGeometry,
  Mesh,
  Vector3,
} from "three";
import {
  attribute,
  cross,
  length,
  mod,
  normalize,
  positionGeometry,
  smoothstep,
  texture,
  uniform,
  varying,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { whiteLight } from "./air";
import { createPuffTexture } from "./puffTexture";
import { addNumbers, createQuads } from "./quads";
import { createShares } from "./random";
import { asWorn } from "./sight";

const COUNT = 44;
/** They come again after so many metres, faded out by half of it. */
const PERIOD_METERS = 900;
const SEEN_METERS = 430;
/** Nearer than this one would fill the picture. */
const CLOSEST_METERS = 25;
const CLEAR_METERS = 110;
/** How long they are for how thick: the wind has drawn them out. */
const STRETCH = 4.5;
const DENSITY = 0.13;

/**
 * Thin shreds of mist round the jet. There is nothing else near by up there,
 * and without them five hundred knots look like none.
 */
export class Wisps extends Mesh<
  InstancedBufferGeometry,
  MeshBasicNodeMaterial
> {
  protected readonly _texture: DataTexture;
  protected readonly _eye = uniform(new Vector3());
  protected readonly _along = uniform(new Vector3(0, 0, -1));

  constructor() {
    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
    });

    super(createQuads(COUNT), material);
    this._texture = createPuffTexture();
    this.frustumCulled = false;
    this.renderOrder = 2;
    this._scatter();
    this._dress();
  }

  /** @hot */
  follow({
    position,
    velocity,
  }: {
    position: Vector3;
    velocity: Vector3;
  }): void {
    // Small numbers, which the graphics card adds up without a shiver
    this._eye.value.set(
      position.x % PERIOD_METERS,
      position.y % PERIOD_METERS,
      position.z % PERIOD_METERS,
    );
    if (velocity.lengthSq() > 1) this._along.value.copy(velocity).normalize();
  }

  override dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this._texture.dispose();
  }

  protected _scatter(): void {
    const places = addNumbers(this.geometry, "place", COUNT);
    const random = createShares(41);

    for (let i = 0; i < COUNT; i += 1) {
      places.setXYZW(
        i,
        random() * PERIOD_METERS,
        random() * PERIOD_METERS,
        random() * PERIOD_METERS,
        7 + 13 * random(),
      );
    }
  }

  protected _dress(): void {
    const place = attribute<"vec4">("place", "vec4");
    const half = PERIOD_METERS / 2;
    const center = mod(place.xyz.sub(this._eye).add(half), PERIOD_METERS).sub(
      half,
    );
    const corner = positionGeometry.xy;
    const aside = normalize(
      cross(this._along, normalize(center)).add(vec3(0, 1e-4, 0)),
    );
    const meters = varying(length(center));

    this.material.positionNode = center
      .add(this._along.mul(corner.x).mul(place.w).mul(STRETCH))
      .add(aside.mul(corner.y).mul(place.w));
    this.material.colorNode = asWorn(whiteLight.mul(1.15));
    this.material.opacityNode = texture(
      this._texture,
      varying(corner).mul(0.5).add(0.5),
    )
      .x.mul(smoothstep(CLOSEST_METERS, CLEAR_METERS, meters))
      .mul(smoothstep(CLEAR_METERS * 2, SEEN_METERS, meters).oneMinus())
      .mul(DENSITY);
  }
}
