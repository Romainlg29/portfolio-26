import { CustomBlending, DoubleSide } from "three";
import {
  attribute,
  cameraPosition,
  float,
  Fn,
  fwidth,
  max,
  mix,
  mx_noise_float,
  positionWorld,
  smoothstep,
  step,
  texture,
  uv,
  varying,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import {
  eyePlace,
  type GroundShade,
  landLight,
} from "../ground/GroundMaterial";
import { throughAir } from "../scene/air";
import { asWorn } from "../scene/sight";
import { LAYER } from "./pavementShape";
import { asphaltAt, grain, repeated, slabsAt, stripe } from "./surfaces";

type Value = Node<"float">;

/** What each sends back of the light. */
const ASPHALT = vec3(0.135, 0.134, 0.132);
const CONCRETE = vec3(0.27, 0.262, 0.245);
const DRY_GRASS = vec3(0.2, 0.175, 0.085);
const GREEN_GRASS = vec3(0.085, 0.105, 0.035);
const YELLOW = vec3(0.62, 0.42, 0.04);
const WHITE = vec3(0.7, 0.7, 0.68);

/**
 * The photograph of the land tells it all from afar, and close by it is a blur:
 * the grass is there up to here, in metres, and what is paved up to there.
 */
const GRASS_SEEN = { from: 450, until: 40, most: 0.75 } as const;
const PAVED_SEEN = { from: 14_000, until: 5000 } as const;

const LINE_HALF = 0.2;
/** Two whole lines and then two broken ones, across the way. */
const HOLD = { half: 0.17, apart: 0.55, dash: 0.9 } as const;

/** Whether it is a layer, or one over it. */
const isFrom = (layer: Value, least: number): Value => step(least - 0.5, layer);

/** How much of a pixel is painted, on a strip that is laid out for it. */
const paintAt = (layer: Value, pixel: Value): Value => {
  const { x: far, y: off } = uv();
  const line = stripe(off, LINE_HALF, pixel);
  const { half, apart, dash } = HOLD;
  const whole = stripe(off.sub(apart * 1.5), half, pixel).add(
    stripe(off.sub(apart / 2), half, pixel),
  );
  const broken = stripe(off.add(apart / 2), half, pixel)
    .add(stripe(off.add(apart * 1.5), half, pixel))
    .mul(stripe(repeated(far, dash * 2), dash / 2, pixel));
  const isHold = isFrom(layer, LAYER.hold).mul(
    isFrom(layer, LAYER.stop).oneMinus(),
  );

  return mix(line, whole.add(broken), isHold);
};

/** Tufts and bare earth, and how much of the photograph they hide. */
const grassAt = (pixel: Value): Node<"vec4"> => {
  const place = uv();
  const patches = mx_noise_float(vec3(place.div(11), 2))
    .mul(0.6)
    .add(0.5);
  const tufts = grain(place, 0.11, pixel)
    .mul(0.75)
    .add(grain(place, 0.5, pixel).mul(0.55))
    .add(grain(place, 3.1, pixel).mul(0.3));

  return vec4(
    mix(DRY_GRASS, GREEN_GRASS, patches.clamp(0, 1)).mul(tufts.add(1).max(0.2)),
    GRASS_SEEN.most,
  );
};

/** All that lies flat round the runways, one layer on the other. */
export class PavementMaterial extends MeshBasicNodeMaterial {
  /** @param shade How all of the island is lit */
  constructor({ texture: map, scale }: GroundShade) {
    // It is blended among what is solid: the clouds are drawn over a copy of all that is
    super({
      fog: false,
      blending: CustomBlending,
      // Its layers hide each other by their order alone, as they are all as near
      depthWrite: false,
      side: DoubleSide,
    });

    const seen = Fn(() => {
      const layer = varying(attribute<"float">("layer", "float"));
      const place = uv();
      const pixel = max(fwidth(place.x), fwidth(place.y)).max(0.002).toVar();
      const away = positionWorld.sub(cameraPosition).length();
      const lit = texture(
        map,
        positionWorld.xz.add(eyePlace).mul(scale).add(0.5),
      );
      const patches = mx_noise_float(vec3(place.div(19), 5))
        .mul(0.13)
        .add(1);
      const isPaved = isFrom(layer, LAYER.paved);
      const isPaint = isFrom(layer, LAYER.line);
      const paved = mix(
        ASPHALT.mul(asphaltAt(place, pixel)),
        CONCRETE.mul(slabsAt(place, pixel)),
        isFrom(layer, LAYER.apron),
      ).mul(patches);
      const paint = mix(YELLOW, WHITE, isFrom(layer, LAYER.stop));
      const near = smoothstep(PAVED_SEEN.from, PAVED_SEEN.until, away);
      const grass = grassAt(pixel).toVar();
      const color = mix(grass.xyz, mix(paved, paint, isPaint), isPaved);
      const share = mix(
        grass.w.mul(smoothstep(GRASS_SEEN.from, GRASS_SEEN.until, away)),
        mix(float(1), paintAt(layer, pixel), isPaint).mul(near),
        isPaved,
      );

      return vec4(
        asWorn(
          throughAir(color.mul(landLight(vec3(0, 1, 0) as Node<"vec3">, lit))),
        ),
        share,
      );
    })().toVar();

    this.colorNode = seen.xyz;
    this.opacityNode = seen.w;
  }
}

/**
 * Draws nothing, and keeps how near the pavement is once all of it is painted:
 * where the land is not there yet, the sea would be drawn over it.
 */
export const createPavementDepth = (): MeshBasicNodeMaterial =>
  new MeshBasicNodeMaterial({ colorWrite: false, side: DoubleSide });
