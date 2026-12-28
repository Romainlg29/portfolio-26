import {
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  Vector2,
  type Vector3,
} from "three";
import {
  mix,
  mx_fractal_noise_float,
  positionWorld,
  smoothstep,
  uniform,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { hazeLight, throughAir, whiteLight } from "../scene/air";
import { asWorn } from "../scene/sight";
import { DECK } from "./airOf";

const RADIUS_METERS = 120_000;
const SEGMENTS = 48;
const DRIFTS = 14;
/** What is darkest from below, and brightest from above. */
const BELOW = { dark: 0.42, bright: 1.15 } as const;
const ABOVE = { dark: 1.5, bright: 2.5 } as const;
const HEAP_METERS = 4200;

type Sheet = Mesh<CircleGeometry, MeshBasicNodeMaterial>;

/**
 * The clouds of a storm: two sheets, the underside of the deck and its top. What
 * is between them hides everything by the haze (`writeAir`). It is as cheap as
 * the sky itself, so a headset and a phone have the same one, and nobody sees
 * through a gap that the other pilot does not have.
 */
export class StormDeck extends Group {
  protected readonly _eye = uniform(new Vector2());
  protected readonly _sheets: readonly Sheet[];
  protected readonly _shape = new CircleGeometry(
    RADIUS_METERS,
    SEGMENTS,
  ).rotateX(-Math.PI / 2);

  constructor() {
    super();
    this._sheets = [
      this._createSheet(DECK.baseMeters, BELOW),
      this._createSheet(DECK.topMeters, ABOVE),
    ];
    this.add(...this._sheets);
    this.visible = false;
  }

  /** @hot */
  follow(eye: Vector3): void {
    this._eye.value.set(eye.x, eye.z);
    this.position.y = -eye.y;
  }

  override dispose(): void {
    this._shape.dispose();
    for (const { material } of this._sheets) material.dispose();
  }

  protected _createSheet(
    altitude: number,
    { dark, bright }: Readonly<{ dark: number; bright: number }>,
  ): Sheet {
    const material = new MeshBasicNodeMaterial({
      side: DoubleSide,
      fog: false,
    });
    const place = positionWorld.xz.add(this._eye).div(HEAP_METERS);
    const heaps = mx_fractal_noise_float(
      vec3(place.x, altitude / DRIFTS, place.y),
      4,
    );
    const light = mix(dark, bright, smoothstep(-0.55, 0.6, heaps));
    const own = mix(whiteLight, hazeLight, 0.35);

    material.colorNode = asWorn(throughAir(own.mul(light)));

    const sheet = new Mesh(this._shape, material);

    sheet.name = "StormDeck";
    sheet.position.y = altitude;
    sheet.frustumCulled = false;
    sheet.renderOrder = 0.8;

    return sheet;
  }
}
