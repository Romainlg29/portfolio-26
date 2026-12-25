import type { MeshStandardMaterial } from "three";
import {
  cameraWorldMatrix,
  dot,
  float,
  Fn,
  If,
  length,
  mix,
  normalWorld,
  positionViewDirection,
  positionWorld,
  sin,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { engineGlow } from "./engineGlow";
import { strongestOf } from "./flameColors";
import { litFrame } from "./frameGlow";
import type { Lighting } from "./Lighting";
import { reflectanceOf } from "./reflectance";
import { TUNNEL } from "./tunnelFire";
import { workLight } from "./workLamps";

/** Where `tools/hangar`'s `tunnel_art` lays its picture over the front. */
const PLATE = {
  leftMeters: 2.9,
  topMeters: 2.92 + TUNNEL.heightMeters,
  widthMeters: 5.8,
  heightMeters: 5.4375,
  pixels: 1024,
  behindMeters: 12.55,
} as const;
/** How steep a step of its relief is, from one pixel to the next. */
const RELIEF = 5;
/** A stencil is that much lighter than the steel it is on. */
const STENCIL_GAIN = 11;
const YELLOW = vec3(0.24, 0.145, 0.018);
/** The finish is one place of the palette: it is worn a little round it. */
const WEAR_UV = 0.07;
const PALETTE_LEVEL = 1;
const TO_PLATE = 0.61;
/** The two lamps over the plate shine down on it from before it. */
const TO_LAMPS = vec3(0, 0.79, -TO_PLATE);
/** Where heat has left its colours, out from the lip. */
const LIP_METERS = 2.2;
const TEMPERED_METERS = 0.62;
const BLUED = vec3(0.55, 0.72, 1.5);
const STRAWED = vec3(1.75, 1.12, 0.5);
/** Its edges are to be seen in the dark: more of the strips than a wall's. */
const SHINE = 2.6;

/** What the picture says of a point, and how the surface leans there. */
type Front = {
  /** How far the point is on what faces the jet, 0 to 1 */
  share: Node<"float">;
  shade: Node<"float">;
  yellow: Node<"float">;
  normal: Node<"vec3">;
};

const frontOf = (plate: Lighting["tunnelPlate"]): Front => {
  const place = vec2(
    float(PLATE.leftMeters).sub(positionWorld.x).div(PLATE.widthMeters),
    float(PLATE.topMeters).sub(positionWorld.y).div(PLATE.heightMeters),
  ).toVar();
  const step = 1 / PLATE.pixels;
  const read = texture(plate, place).toVar();
  const across = texture(plate, place.add(vec2(step, 0))).y.sub(read.y);
  const down = texture(plate, place.add(vec2(0, step))).y.sub(read.y);
  const share = smoothstep(-0.6, -0.9, normalWorld.z)
    .mul(positionWorld.z.lessThan(PLATE.behindMeters).select(1, 0))
    .toVar();

  return {
    share,
    shade: read.x,
    yellow: read.z.mul(share),
    normal: normalWorld
      .add(vec3(across, down, 0).mul(share.mul(RELIEF)))
      .normalize()
      .toVar(),
  };
};

/** Blue by the lip, then straw, then the steel's own: in uneven rings. */
const temper = (share: Node<"float">): Node<"vec3"> => {
  const offset = positionWorld.xy.sub(vec2(0, TUNNEL.heightMeters));
  const out = length(offset)
    .sub(LIP_METERS)
    .div(TEMPERED_METERS)
    .add(sin(offset.x.mul(4.1).add(sin(offset.y.mul(5.3)))).mul(0.09))
    .toVar();
  const color = mix(BLUED, STRAWED, smoothstep(0.12, 0.42, out));

  return mix(
    vec3(1),
    mix(color, vec3(1), smoothstep(0.5, 1, out)),
    share.mul(0.85),
  );
};

/** The finish's colour, roughness and metalness, worn from place to place. */
const finishOf = ({ map, roughnessMap }: MeshStandardMaterial) => {
  const { x, y, z } = positionWorld;
  const wear = vec2(
    sin(x.mul(1.3).add(z.mul(2.1)).add(y.mul(0.4))),
    sin(y.mul(1.9).sub(z.mul(0.7)).add(x.mul(0.6))),
  ).mul(WEAR_UV);
  const place = uv().add(wear);

  return {
    paint: texture(map!, place, PALETTE_LEVEL).rgb,
    roughness: texture(roughnessMap!, place, PALETTE_LEVEL).y,
  };
};

/**
 * The outside of the exhaust tunnel and what stands round it: its light is
 * baked, as the hangar's is, but it is seen from close. So its front has the
 * weld seams, the rivets, the stencils and the stains of a picture, which its
 * lamps and the fire light each on its own side.
 */
export class TunnelFrameMaterial extends MeshBasicNodeMaterial {
  constructor(source: MeshStandardMaterial, lighting: Lighting) {
    super();
    this.name = source.name;
    this.side = source.side;

    const { paint: finish, roughness } = finishOf(source);
    const front = frontOf(lighting.tunnelPlate);
    const { normal, share, shade, yellow } = front;
    const stencil = shade.sub(0.5).max(0).mul(STENCIL_GAIN);
    const steel = finish
      .mul(temper(share))
      .mul(mix(float(1), shade.mul(2.3).add(stencil), share));
    const paint = mix(steel, YELLOW.mul(shade.mul(2)), yellow).toVar();
    const relief = dot(normal, TO_LAMPS).max(0).div(TO_PLATE);
    const baked = (lighting.lightOn(source.name) ?? vec3(0))
      .mul(mix(float(1), relief.min(3), share))
      .add(workLight(positionWorld, normal).mul(lighting.mood.lamps));
    const toEye = positionViewDirection
      .transformDirection(cameraWorldMatrix)
      .toVar();
    const shine = lighting
      .shineFrom(toEye.negate().reflect(normal), roughness)
      .mul(
        reflectanceOf(
          dot(normal, toEye).saturate(),
          paint.mul(0.5).add(0.04),
          roughness,
        ),
      )
      .mul(lighting.shareOfShine(source.name))
      .mul(SHINE);
    const flames = engineGlow(normal);

    this.fragmentNode = Fn(() => {
      const fire = vec3(flames).toVar();

      If(strongestOf(fire).greaterThan(0), () => {
        fire.assign(litFrame(fire, positionWorld, normal));
      });

      return vec4(paint.mul(baked.add(fire)).add(shine), 1);
    })();
  }
}
