import {
  cameraPosition,
  dot,
  float,
  Fn,
  If,
  positionWorld,
  reflect,
  smoothstep,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { FLAME, flameUniforms } from "./flameLines";
import { pastHull } from "./hullShade";
import { fireStrength, TUNNEL } from "./tunnelFire";

/** How thick a flame is, and the mouth's fire, as they are seen in the skin. */
const FLAME_RADIUS_METERS = 0.4;
const MOUTH_RADIUS_METERS = 1.5;
const FLAME_STRENGTH = 4;
/**
 * A grey paint, and AgX after it, would leave their orange a tan: it is given a
 * little less than no blue, as in `emberColor`, which the strips' has to spare.
 */
const SKIN_COLOR = vec3(1, 0.65, -0.8);
const MOUTH_COLOR = vec3(1, 0.2, -0.05);
const MOUTH_STRENGTH = 150;
/** A flame ends in the tunnel, where the mouth goes on for it. */
const END_METERS = TUNNEL.mouthMeters;
/** As smooth as this it is one of the canopy's mirrors, which look over the jet. */
const MIRROR_ROUGHNESS = 0.08;
/** They see less of the mouth than of what glows over it: how high that is. */
const MIRRORED_ABOVE_METERS = 0.4;
const PAINT_ROUGHNESS = 0.16;

/** 1 for a mirror, and 0 for any paint and worn steel. */
export const isMirror = (roughness: Node<"float">): Node<"float"> =>
  smoothstep(MIRROR_ROUGHNESS, PAINT_ROUGHNESS, roughness).oneMinus();

/** A surface that reflects: its place, which way it faces and how it shines. */
type Shiny = {
  place: Node<"vec3">;
  facing: Node<"vec3">;
  toEye: Node<"vec3">;
  /** The square of its roughness */
  spread: Node<"float">;
  /** What it reflects of a light straight ahead of it */
  shine: Node<"vec3">;
};

/** What a lamp as large as this gives back to the eye, by GGX. */
const gleamOf = (
  { facing, toEye, spread, shine }: Shiny,
  to: Node<"vec3">,
  radiusMeters: number,
): Node<"vec3"> => {
  const squared = dot(to, to).toVar();
  const toLamp = to.mul(squared.inverseSqrt()).toVar();
  const half = toLamp.add(toEye).normalize().toVar();
  // A large lamp is seen over more of a skin, and dimmer at each point of it
  const wide = spread
    .add(squared.inverseSqrt().mul(radiusMeters / 2))
    .min(1)
    .toVar();
  const narrowed = wide.mul(wide).toVar();
  const lean = dot(facing, half).saturate();
  const lobe = lean.mul(lean).mul(narrowed.sub(1)).add(1);
  const slant = dot(toEye, half).saturate().oneMinus().toVar();
  const fresnel = shine.add(shine.oneMinus().mul(slant.pow(5)));
  const lit = dot(facing, toLamp).saturate();
  const seen = dot(facing, toEye).abs();
  // The masking of a rough skin, as Schlick has it
  const masking = lit
    .mul(spread.mul(0.5).oneMinus())
    .add(spread.mul(0.5))
    .mul(seen.mul(spread.mul(0.5).oneMinus()).add(spread.mul(0.5)));

  return fresnel.mul(
    spread
      .mul(spread)
      .div(lobe.mul(lobe).mul(masking.max(0.02)).mul(4))
      .mul(lit)
      .div(squared.add(radiusMeters * radiusMeters)),
  );
};

/** The way to the point of a flame that a mirror here would show the eye. */
const toFlame = (
  { place, facing, toEye }: Shiny,
  aside: Node<"float">,
  lengthMeters: Node<"float">,
): Node<"vec3"> => {
  const start = vec3(aside, FLAME.heightMeters, FLAME.exitMeters).sub(place);
  const seenIn = reflect(toEye.negate(), facing).toVar();
  // Where a line behind the nozzle is nearest to a ray: Karis's tube light
  const along = seenIn.z;
  const meters = along
    .mul(dot(seenIn, start))
    .sub(start.z)
    .div(along.mul(along).oneMinus().max(0.01))
    .clamp(0, lengthMeters);

  return start.add(vec3(0, 0, meters)).toVar();
};

/**
 * What the skin of the jet mirrors of the fire behind it: its nearer flame, and
 * the lit mouth of the tunnel. Seen along the skin it is most of their light, as
 * the paint itself takes nearly all that falls on it.
 */
export const flameGleam = (
  facing: Node<"vec3">,
  roughness: Node<"float">,
  shine: Node<"vec3">,
): Node<"vec3"> =>
  Fn(() => {
    const gleam = vec3(0).toVar();
    // Read before the branch, where they are still the same for all
    const place = positionWorld.toVar();
    const surface: Shiny = {
      place,
      facing: facing.toVar(),
      toEye: cameraPosition.sub(place).normalize().toVar(),
      spread: roughness.mul(roughness).max(0.04).toVar(),
      shine: shine.toVar(),
    };
    const { leftLight, rightLight, leftMeters, rightMeters } = flameUniforms;

    If(leftLight.x.add(rightLight.x).greaterThan(0), () => {
      const isRight = place.x.greaterThan(0);
      const light = vec3(isRight.select(rightLight, leftLight));
      const lengthMeters = float(isRight.select(rightMeters, leftMeters)).min(
        END_METERS - FLAME.exitMeters,
      );
      const aside = isRight.select(FLAME.asideMeters, -FLAME.asideMeters);
      const flame = gleamOf(
        surface,
        toFlame(surface, float(aside), lengthMeters),
        FLAME_RADIUS_METERS,
      );
      const mirror = isMirror(roughness).toVar();
      const toMouth = vec3(
        0,
        mirror.mul(MIRRORED_ABOVE_METERS).add(TUNNEL.heightMeters),
        TUNNEL.mouthMeters,
      ).sub(place);
      const seen = pastHull(place, surface.facing).max(mirror);
      const mouth = gleamOf(surface, toMouth, MOUTH_RADIUS_METERS);

      gleam.assign(
        light
          .mul(SKIN_COLOR)
          .mul(flame)
          .mul(FLAME_STRENGTH)
          .add(MOUTH_COLOR.mul(mouth).mul(fireStrength.mul(MOUTH_STRENGTH)))
          .mul(seen),
      );
    });

    return gleam;
  })();
