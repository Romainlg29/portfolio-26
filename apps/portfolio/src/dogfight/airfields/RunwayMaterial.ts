import type { Texture } from "three";
import {
  abs,
  attribute,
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
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import {
  eyePlace,
  type GroundShade,
  landLight,
} from "../ground/GroundMaterial";
import { throughAir } from "../scene/air";
import { asWorn } from "../scene/sight";
import { DIGITS } from "./digits";
import { asphaltAt, grain, repeated, stripe } from "./surfaces";

/** What each sends back of the light. */
const ASPHALT = vec3(0.1, 0.101, 0.104);
const SHOULDER = vec3(0.16, 0.152, 0.138);
const PAINT = vec3(0.7, 0.7, 0.68);
/** Rubber that landings left, darker than what it lies on. */
const RUBBER = 0.45;

/** All in metres: from the end, along the runway, and from its middle, across. */
const LINE = { half: 0.45, dash: 30, every: 50, from: 78 } as const;
const EDGE = { inside: 1.2, half: 0.45 } as const;
const BARS = { middle: 21, half: 15, every: 3.6, thick: 0.9 } as const;
const NUMBER = { from: 46, long: 12, wide: 5.2, gap: 1 } as const;
const AIM = { middle: 322, half: 22, aside: 10, thick: 3 } as const;
/** Smaller bars that tell how much of it is behind. */
const TOUCHES = {
  from: 150,
  every: 150,
  until: 610,
  half: 11,
  aside: 9,
  thick: 1.5,
} as const;
const RUBBER_FROM = 180;
const RUBBER_TO = 950;

type Value = Node<"float">;

/** Its two digits, as somebody who lands reads them. */
const numberAt = (
  digits: Texture,
  along: Value,
  across: Value,
  number: Node<"vec2">,
): Value => {
  const { from, long, wide, gap } = NUMBER;
  const isRight = step(0, across);
  const digit = mix(number.x, number.y, isRight);
  const fromLeft = abs(across).sub(gap / 2);
  const share = mix(float(wide).sub(fromLeft), fromLeft, isRight).div(wide);
  const height = along.sub(from).div(long);
  const isInside = step(0, share)
    .mul(step(share, 1))
    .mul(step(0, height))
    .mul(step(height, 1));
  const place = vec2(digit.add(share.clamp(0.02, 0.98)).div(DIGITS), height);

  return texture(digits, place).x.mul(isInside);
};

/** What is painted on a runway, from none, 0, to all, 1. */
const paintAt = (digits: Texture): Value => {
  // Along it, and to the right of whoever lands from its first end
  const place = uv();
  const size = varying(attribute<"vec2">("size", "vec2"));
  const numbers = varying(attribute<"vec4">("numbers", "vec4"));
  const isSecond = step(size.x.div(2), place.x);
  // Both ends are painted alike, each for those who come over it
  const along = mix(place.x, size.x.sub(place.x), isSecond).toVar();
  const across = place.y.mul(isSecond.mul(-2).add(1)).toVar();
  const pixel = vec2(
    fwidth(place.x).max(0.01),
    fwidth(place.y).max(0.01),
  ).toVar();
  const aside = abs(across).toVar();
  const half = size.y.div(2);
  const number = mix(numbers.xy, numbers.zw, isSecond);

  const line = stripe(across, LINE.half, pixel.y)
    .mul(stripe(repeated(along, LINE.every), LINE.dash / 2, pixel.x))
    .mul(step(LINE.from, along));
  const edge = stripe(aside.sub(half.sub(EDGE.inside)), EDGE.half, pixel.y);
  const bars = stripe(along.sub(BARS.middle), BARS.half, pixel.x)
    .mul(
      stripe(
        repeated(aside.add(BARS.every / 2), BARS.every),
        BARS.thick,
        pixel.y,
      ),
    )
    .mul(step(aside, half.sub(3)))
    .mul(step(BARS.every / 2, aside));
  const aim = stripe(along.sub(AIM.middle), AIM.half, pixel.x).mul(
    stripe(aside.sub(AIM.aside), AIM.thick, pixel.y),
  );
  const touches = stripe(
    repeated(along.sub(TOUCHES.from).add(TOUCHES.every / 2), TOUCHES.every),
    TOUCHES.half,
    pixel.x,
  )
    .mul(stripe(aside.sub(TOUCHES.aside), TOUCHES.thick, pixel.y))
    .mul(step(TOUCHES.from / 2, along))
    .mul(step(along, TOUCHES.until))
    .mul(step(AIM.half + 20, abs(along.sub(AIM.middle))));

  return line
    .add(edge)
    .add(bars)
    .add(aim)
    .add(touches)
    .add(numberAt(digits, along, across, number))
    .clamp(0, 1);
};

/** Where wheels come down, on both sides of the middle, from 0 to 1. */
const rubberAt = (): Value => {
  const place = uv();
  const size = varying(attribute<"vec2">("size", "vec2"));
  const along = place.x.min(size.x.sub(place.x));
  const touched = smoothstep(RUBBER_FROM, RUBBER_FROM + 180, along).mul(
    smoothstep(RUBBER_TO, RUBBER_FROM + 280, along),
  );
  const tracks = smoothstep(4.5, 1, abs(abs(place.y).sub(3.4)));
  const streaks = mx_noise_float(vec3(place.x.div(38), place.y.mul(1.7), 3))
    .mul(0.5)
    .add(0.55);

  // One tyre after the other, each as wide as it is
  const tyres = smoothstep(
    0.1,
    0.45,
    mx_noise_float(vec3(place.x.div(26), place.y.mul(5), 8)),
  )
    .mul(smoothstep(11, 5, abs(place.y)))
    .mul(0.55);

  return touched.mul(tracks.mul(streaks).add(tyres)).clamp(0, 1);
};

/**
 * The runways as they are painted: one shader draws all of them, as each says by
 * its corners how long it is and what its numbers are.
 */
export class RunwayMaterial extends MeshBasicNodeMaterial {
  /**
   * @param digits All ten of them, in one picture
   * @param shade How all of the island is lit
   */
  constructor(digits: Texture, shade: GroundShade) {
    super({ fog: false });

    const { texture: map, scale } = shade;

    this.colorNode = Fn(() => {
      const size = varying(attribute<"vec2">("size", "vec2"));
      const place = uv();
      const ground = positionWorld.xz.add(eyePlace);
      const lit = texture(map, ground.mul(scale).add(0.5));
      const patches = mx_noise_float(vec3(place.div(vec2(23, 9)), 0))
        .mul(0.12)
        .add(1);
      const pixel = max(fwidth(place.x), fwidth(place.y)).max(0.002).toVar();
      // Paint wears off where the stones stick out, and tyres go over it
      const wear = grain(place, 0.3, pixel).mul(0.5).add(0.98).clamp(0.6, 1);
      const isShoulder = smoothstep(
        size.y.div(2),
        size.y.div(2).add(0.4),
        abs(place.y),
      );
      const worn = mix(ASPHALT, SHOULDER, isShoulder)
        .mul(patches)
        .mul(asphaltAt(place, pixel))
        .mul(rubberAt().mul(-RUBBER).add(1));
      const color = mix(
        worn,
        PAINT.mul(rubberAt().mul(-RUBBER).add(1)),
        paintAt(digits).mul(isShoulder.oneMinus()).mul(wear),
      );

      return asWorn(
        throughAir(color.mul(landLight(vec3(0, 1, 0) as Node<"vec3">, lit))),
      );
    })();
  }
}
