import {
  atan,
  cameraWorldMatrix,
  float,
  Fn,
  fwidth,
  If,
  length,
  max,
  mix,
  normalView,
  normalWorld,
  positionViewDirection,
  positionWorld,
  sin,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import type { Lighting } from "./Lighting";
import {
  fireDepth,
  fireSeconds,
  fireStrength,
  lipHeat,
  TUNNEL,
} from "./tunnelFire";

/** Scorched steel, and what the heat has turned its first metre into. */
const STEEL = vec3(0.075, 0.07, 0.066);
const TEMPERED = vec3(0.12, 0.074, 0.042);
const BLUED = vec3(0.045, 0.052, 0.085);
/** What of the hangar's light finds its way in, for the mouth to have a shape. */
const NIGHT = 0.012;
const LAMP = vec3(1, 0.62, 0.3).mul(0.0065);
/** The liner's holes: how far apart, and how large of that. */
const HOLE_PITCH_METERS = 0.062;
const HOLE_RADIUS = 0.3;
/** The fire's colour where it comes in, and where it ends, less burnt. */
const NEAR_FIRE = vec3(1, 0.36, 0.1);
const FAR_FIRE = vec3(1, 0.24, 0.045);
const FIRE_STRENGTH = 6.8;
/** Where the fire meets the vanes that turn it up: a white hot heart. */
const HEART = vec3(3.4, 0.95, 0.17);
const HEART_STARTS_METERS = TUNNEL.lengthMeters + 0.06;
/** Metal that glows by itself, dark red to orange. */
const DULL_RED = vec3(0.9, 0.09, 0.012);
const ORANGE = vec3(1.15, 0.24, 0.03);
const LAMP_ANGLE = (TUNNEL.lampDegrees * Math.PI) / 180;

/** A point of the tunnel, by the axis it is round. */
type TunnelPlace = {
  /** From the mouth in */
  depth: Node<"float">;
  offset: Node<"vec2">;
  radius: Node<"float">;
  angle: Node<"float">;
  /** To the nearest rib: before it, less than 0 */
  toRib: Node<"float">;
};

const placeInTunnel = (): TunnelPlace => {
  const depth = positionWorld.z.sub(TUNNEL.mouthMeters).toVar();
  const offset = positionWorld.xy.sub(vec2(0, TUNNEL.heightMeters)).toVar();
  const pitches = depth.div(TUNNEL.ribPitchMeters).add(0.5);

  return {
    depth,
    offset,
    radius: length(offset).toVar(),
    angle: atan(offset.y, offset.x).toVar(),
    toRib: pitches.fract().sub(0.5).mul(TUNNEL.ribPitchMeters).toVar(),
  };
};

/** Holes in rows, even grey from where they are too small to be told apart. */
const perforation = ({ depth, angle }: TunnelPlace): Node<"float"> => {
  const row = depth.div(HOLE_PITCH_METERS * 0.87).toVar();
  const around = angle.mul(TUNNEL.radiusMeters / HOLE_PITCH_METERS);
  const staggered = around.add(row.floor().mod(2).mul(0.5));
  const away = length(vec2(staggered.fract(), row.fract()).sub(0.5));
  // The angle jumps by a turn on one side: the depth tells how far off it is
  const blur = fwidth(row).add(length(fwidth(positionWorld.xy)).mul(6));
  const plain = smoothstep(0.35, 0.9, blur);
  const hole = smoothstep(HOLE_RADIUS + 0.08, HOLE_RADIUS - 0.08, away);

  return mix(hole, float(0.3), plain);
};

/** Its paint: soot in streaks, tempered at the lip, holes between the ribs. */
const paintOf = (place: TunnelPlace): Node<"vec3"> => {
  const { depth, angle, toRib } = place;
  const streaks = sin(angle.mul(9).add(sin(angle.mul(4)).mul(2.3)))
    .mul(
      sin(angle.mul(23).add(depth.mul(0.7)))
        .mul(0.3)
        .add(0.7),
    )
    .mul(0.16)
    .add(0.84);
  const soot = mix(float(1), float(0.5), smoothstep(1, 5, depth));
  const isLiner = smoothstep(0.07, 0.09, toRib.abs()).mul(
    smoothstep(0.42, 0.46, depth),
  );
  const tempered = mix(TEMPERED, BLUED, smoothstep(0.05, 0.55, depth));

  return (
    mix(tempered, STEEL, smoothstep(0.35, 1.4, depth))
      .mul(streaks)
      .mul(soot)
      // The vanes at the end are black, but for the fire on them
      .mul(
        smoothstep(HEART_STARTS_METERS, HEART_STARTS_METERS + 0.1, depth)
          .mul(0.7)
          .oneMinus(),
      )
      .mul(perforation(place).mul(0.8).mul(isLiner).oneMinus())
  );
};

/** The small lamps' light, in a pool round each. */
const lampPools = ({
  depth,
  offset,
  radius,
  toRib,
}: TunnelPlace): Node<"vec3"> => {
  // The lip has none: its nearest are the first rib's
  const along = depth
    .lessThan(TUNNEL.ribPitchMeters / 2)
    .select(depth.sub(TUNNEL.ribPitchMeters), toRib);
  const lamp = vec2(Math.cos(LAMP_ANGLE), Math.sin(LAMP_ANGLE)).mul(radius);
  const aside = length(offset.abs().sub(lamp));

  return LAMP.div(aside.mul(aside).add(along.mul(along)).add(0.012));
};

/**
 * What the fire on its axis lights: as far in as its front has come, waves of
 * it going aft, and brightest where it ends on the turning vanes. The waves
 * change it by less than a tenth, which is no flashing.
 */
const fireOn = ({ depth, radius, toRib }: TunnelPlace): Node<"vec3"> => {
  const wave = sin(depth.mul(2.3).sub(fireSeconds.mul(21)))
    .mul(0.025)
    .add(sin(depth.mul(4.7).sub(fireSeconds.mul(34.7))).mul(0.018))
    .add(1);
  const reached = smoothstep(fireDepth.sub(1.6), fireDepth, depth).oneMinus();
  const along = mix(float(1), float(0.36), smoothstep(0, 3.6, depth)).add(
    smoothstep(3.6, TUNNEL.lengthMeters, depth).mul(1.1),
  );
  const inward = normalWorld.xy
    .dot(positionWorld.xy.sub(vec2(0, TUNNEL.heightMeters)))
    .negate()
    .div(radius)
    .max(0);
  // A rib's face to the fire takes it, and its back is in its own shade
  const facing = inward.add(normalWorld.z.negate().max(0).mul(0.75));
  const behindRib = toRib.greaterThan(0).select(toRib, 1);
  const shade = behindRib.div(-0.16).exp().mul(0.6).oneMinus();

  return mix(NEAR_FIRE, FAR_FIRE, smoothstep(0, 7, depth)).mul(
    reached
      .mul(along)
      .mul(facing)
      .mul(shade)
      .mul(wave)
      .mul(fireStrength)
      .mul(FIRE_STRENGTH),
  );
};

/** The lip and the ribs behind it, which the fire leaves glowing. */
const glowOfMetal = ({ depth, toRib }: TunnelPlace): Node<"vec3"> => {
  const isRib = smoothstep(0.1, 0.06, toRib.abs()).mul(
    smoothstep(0.42, 0.6, depth),
  );
  const nearLip = max(depth, 0).mul(-0.24).exp();
  const isLip = smoothstep(0.5, 0.05, depth).mul(0.55);
  const heat = lipHeat.mul(nearLip).mul(max(isLip, isRib)).toVar();

  return mix(DULL_RED, ORANGE, heat.mul(heat)).mul(heat.mul(heat));
};

/** The end of the tunnel, once the fire has got there. */
const glowOfEnd = ({ depth, radius }: TunnelPlace): Node<"vec3"> =>
  HEART.mul(
    smoothstep(HEART_STARTS_METERS, HEART_STARTS_METERS + 0.25, depth)
      .mul(radius.mul(radius).mul(-2.4).exp())
      .mul(smoothstep(5, 8, fireDepth))
      .mul(fireStrength),
  );

/** The exhaust tunnel's inside, dark but for its lamps until a flame fills it. */
export class TunnelMaterial extends MeshBasicNodeMaterial {
  constructor(name: string, lighting: Lighting) {
    super();
    this.name = name;

    const direction = positionViewDirection
      .negate()
      .reflect(normalView)
      .transformDirection(cameraWorldMatrix);
    // Read before the branch, where it is still the same for all
    const shine = lighting.shineFrom(direction, float(0.38));

    this.colorNode = Fn(() => {
      const place = placeInTunnel();
      const paint = paintOf(place).toVar();
      const onLip = smoothstep(0.35, -0.02, place.depth);
      const light = vec3(NIGHT).add(lampPools(place)).toVar();
      const glow = vec3(0).toVar();

      If(fireStrength.add(lipHeat).greaterThan(0), () => {
        light.addAssign(fireOn(place));
        glow.assign(glowOfMetal(place).add(glowOfEnd(place)));
      });

      return paint.mul(light).add(glow).add(shine.mul(onLip).mul(0.05));
    })();
  }
}
