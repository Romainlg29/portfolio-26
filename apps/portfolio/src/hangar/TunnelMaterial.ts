import {
  atan,
  cameraWorldMatrix,
  float,
  Fn,
  fwidth,
  If,
  length,
  mix,
  normalView,
  normalWorld,
  positionViewDirection,
  positionWorld,
  sin,
  smoothstep,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { emberColor } from "./emberColor";
import { flameColors } from "./flameColors";
import type { Lighting } from "./Lighting";
import { lipHeatOn, lipPaint, spliceAt, toSplice } from "./tunnelSteel";
import {
  fireDepth,
  fireSeconds,
  fireStrength,
  lipHeat,
  TUNNEL,
} from "./tunnelFire";
import { workLight } from "./workLamps";

/** Scorched steel. */
const STEEL = vec3(0.05, 0.047, 0.045);
/** What of the hangar's light finds its way in, for the mouth to have a shape. */
const NIGHT = 0.012;
const LAMP = vec3(1, 0.62, 0.3).mul(0.0065);
/** Of the two lamps over the plate: scale and heat's colours shine a little. */
const LIP_GAIN = 2.4;
/** The liner's holes: how far apart, and how large of that. */
const HOLE_PITCH_METERS = 0.062;
const HOLE_RADIUS = 0.3;
const ROW_METERS = HOLE_PITCH_METERS * 0.87;
/** A whole number, or the rows would not meet where the angle comes round. */
const HOLES_AROUND = Math.round(
  (Math.PI * 2 * TUNNEL.radiusMeters) / HOLE_PITCH_METERS,
);
const HOLE_RADIANS = (Math.PI * 2) / HOLES_AROUND;
/** No hole's middle is nearer than this to a rib, a strap, or the lip. */
const FROM_RIB_METERS = 0.115;
const FROM_STRAP_METERS = 0.085;
const FROM_LIP_METERS = 0.49;
/**
 * The light its steel sends back, by how deep it is: some at the mouth, none a
 * little farther in, and most where the fire ends.
 */
const FIRE = { mouth: 0.42, fades: 0.8, least: 0.05, end: 3.6 } as const;
const END_GLOW_STARTS_METERS = 2.6;
/** Where the fire meets the vanes that turn it up: a white hot heart. */
const HEART_ENERGY = 11;
const HEART_STARTS_METERS = TUNNEL.lengthMeters + 0.06;
/** What hot metal gives by itself: the lip's throat, and the ribs. */
const LIP_ENERGY = 0.52;
/** The lip faces the cold air: of the fire's light, what it takes. */
const LIP_FIRE = 0.16;
/** It is too cold there to glow much: the flames' light is seen on its colours. */
const LIP_LIGHT = 7;
const LIP_EMBER = 0.55;
/** What the plate round it sends back, on the side no flame sees. */
const LIP_BOUNCE = 0.02;
const RIB_ENERGY = 0.22;
/** The lip, from the throat round to its crown and the plate. */
const THROAT_METERS = 1.72;
const CROWN_METERS = 2.12;
const LAMP_ANGLE = (TUNNEL.lampDegrees * Math.PI) / 180;

/** A point of the tunnel, by the axis it is round. */
export type TunnelPlace = {
  /** From the mouth in */
  depth: Node<"float">;
  offset: Node<"vec2">;
  radius: Node<"float">;
  angle: Node<"float">;
  /** To the nearest rib: before it, less than 0 */
  toRib: Node<"float">;
};

/** To the nearest rib from a depth: before it, less than 0. */
const toRibAt = (depth: Node<"float">): Node<"float"> =>
  depth
    .div(TUNNEL.ribPitchMeters)
    .add(0.5)
    .fract()
    .sub(0.5)
    .mul(TUNNEL.ribPitchMeters);

const placeInTunnel = (): TunnelPlace => {
  const depth = positionWorld.z.sub(TUNNEL.mouthMeters).toVar();
  const offset = positionWorld.xy.sub(vec2(0, TUNNEL.heightMeters)).toVar();

  return {
    depth,
    offset,
    radius: length(offset).toVar(),
    angle: atan(offset.y, offset.x).toVar(),
    toRib: toRibAt(depth).toVar(),
  };
};

/**
 * Holes in rows, even grey from where they are too small to be told apart.
 * Each is there whole or not at all, by where its middle is: rows cut through
 * by a rib's edge had teeth.
 */
const holesAt = ({ depth, angle }: TunnelPlace): Node<"float"> => {
  const row = depth.div(ROW_METERS).toVar();
  const shift = row.floor().mod(2).mul(0.5).toVar();
  const around = angle.div(HOLE_RADIANS).add(shift).toVar();
  const away = length(vec2(around.fract(), row.fract()).sub(0.5));
  // The angle jumps by a turn on one side: the depth tells how far off it is
  const blur = fwidth(row).add(length(fwidth(positionWorld.xy)).mul(6));
  const hole = smoothstep(HOLE_RADIUS + 0.08, HOLE_RADIUS - 0.08, away);
  const middle = {
    depth: row.floor().add(0.5).mul(ROW_METERS).toVar(),
    angle: around.floor().add(0.5).sub(shift).mul(HOLE_RADIANS),
  };
  const isWhole = toRibAt(middle.depth)
    .abs()
    .greaterThan(FROM_RIB_METERS)
    .and(middle.depth.greaterThan(FROM_LIP_METERS))
    .and(toSplice(middle.angle).abs().greaterThan(FROM_STRAP_METERS));

  return mix(hole, float(0.3), smoothstep(0.35, 0.9, blur)).mul(
    isWhole.select(1, 0),
  );
};

/** Where the straps are: between the ribs. */
const linerAt = ({ depth, toRib }: TunnelPlace): Node<"float"> =>
  smoothstep(0.07, 0.09, toRib.abs()).mul(smoothstep(0.42, 0.46, depth));

/** Its paint: soot in streaks, tempered at the lip, holes between the ribs. */
const paintOf = (place: TunnelPlace): Node<"vec3"> => {
  const { depth, angle } = place;
  const streaks = sin(angle.mul(9).add(sin(angle.mul(4)).mul(2.3)))
    .mul(
      sin(angle.mul(23).add(depth.mul(0.7)))
        .mul(0.3)
        .add(0.7),
    )
    .mul(0.16)
    .add(0.84);
  const soot = mix(float(1), float(0.5), smoothstep(1, 5, depth));

  return (
    mix(lipPaint(place), STEEL, smoothstep(0.35, 1.4, depth))
      .mul(streaks)
      .mul(soot)
      // The vanes at the end are black, but for the fire on them
      .mul(
        smoothstep(HEART_STARTS_METERS, HEART_STARTS_METERS + 0.1, depth)
          .mul(0.7)
          .oneMinus(),
      )
      .mul(holesAt(place).mul(0.8).oneMinus())
      .mul(spliceAt(place).mul(linerAt(place)).add(1))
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

/** Where soot lies thick and where it has burnt off: uneven, along the gas. */
const scorched = ({ depth, angle }: TunnelPlace): Node<"float"> => {
  const along = sin(angle.mul(13).add(sin(angle.mul(5)).mul(1.9)));
  const blotch = sin(
    angle
      .mul(7)
      .add(depth.mul(3.1))
      .add(sin(depth.mul(5.3)).mul(1.3)),
  );

  return along.mul(0.2).add(blotch.mul(0.18)).add(0.74).max(0.2);
};

/**
 * What the fire on its axis lights: as far in as its front has come, waves of
 * it going aft, and brightest where it ends on the turning vanes. The waves
 * change it by less than a tenth, which is no flashing.
 * @returns How much light it is, for `emberColor`
 */
const fireOn = (place: TunnelPlace): Node<"float"> => {
  const { depth, radius, toRib } = place;
  const wave = sin(depth.mul(2.3).sub(fireSeconds.mul(21)))
    .mul(0.025)
    .add(sin(depth.mul(4.7).sub(fireSeconds.mul(34.7))).mul(0.018))
    .add(1);
  const reached = smoothstep(
    fireDepth.sub(0.7),
    fireDepth.add(0.3),
    depth,
  ).oneMinus();
  const inward = depth.max(0);
  const along = inward
    .mul(-FIRE.fades)
    .exp()
    .mul(FIRE.mouth)
    .add(FIRE.least)
    .add(
      smoothstep(END_GLOW_STARTS_METERS, TUNNEL.lengthMeters, depth)
        .pow(2)
        .mul(FIRE.end),
    );
  const toAxis = normalWorld.xy
    .dot(positionWorld.xy.sub(vec2(0, TUNNEL.heightMeters)))
    .negate()
    .div(radius)
    .max(0);
  // A rib's face to the fire takes it, and its back is in its own shade
  const facing = toAxis.mul(0.7).add(normalWorld.z.negate().max(0).mul(1.2));
  const pastRib = toRib
    .greaterThan(0)
    .select(toRib, toRib.add(TUNNEL.ribPitchMeters));
  // The lip has no rib before it
  const shade = mix(
    float(LIP_FIRE),
    smoothstep(0.08, 0.62, pastRib).mul(0.94).add(0.06),
    smoothstep(0.42, 0.5, depth),
  );

  return reached.mul(along).mul(facing).mul(shade).mul(wave).mul(fireStrength);
};

/** The throat of the lip and the ribs behind it, which the fire leaves hot. */
const heatOfMetal = (place: TunnelPlace): Node<"float"> => {
  const { depth, radius, toRib } = place;
  const isRib = smoothstep(0.1, 0.05, toRib.abs()).mul(
    smoothstep(0.42, 0.6, depth),
  );
  const isLip = smoothstep(0.5, 0.36, depth);
  // Its crown is in the cold air the jet draws in
  const throat = smoothstep(CROWN_METERS, THROAT_METERS, radius).pow(3);
  const nearFire = depth.max(0).mul(-0.3).exp();

  return lipHeat
    .mul(lipHeat)
    .mul(
      throat
        .mul(isLip)
        .mul(lipHeatOn(place))
        .mul(LIP_ENERGY)
        .add(isRib.mul(nearFire).mul(RIB_ENERGY)),
    );
};

/** The end of the tunnel, once the fire has got there. */
const heatOfEnd = ({ depth, radius }: TunnelPlace): Node<"float"> =>
  smoothstep(HEART_STARTS_METERS, HEART_STARTS_METERS + 0.25, depth)
    .mul(radius.mul(radius).mul(-1.9).exp())
    .mul(smoothstep(5, 8, fireDepth))
    .mul(fireStrength)
    .mul(HEART_ENERGY);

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

    const light = Fn(() => {
      const place = placeInTunnel();
      const paint = paintOf(place).toVar();
      const onLip = smoothstep(0.35, -0.02, place.depth).toVar();
      const lamps = vec3(NIGHT).add(lampPools(place));
      const glow = vec3(0).toVar();

      If(fireStrength.add(lipHeat).greaterThan(0), () => {
        const fire = fireOn(place).toVar();
        const onSteel = fire
          .mul(holesAt(place).mul(0.85).oneMinus())
          .mul(mix(float(1), float(LIP_EMBER), onLip))
          .add(heatOfMetal(place))
          .mul(scorched(place));

        glow.assign(
          emberColor(onSteel.add(heatOfEnd(place))).add(
            paint
              .mul(flameColors.onLip.mul(LIP_LIGHT))
              .mul(fire.add(fireStrength.mul(LIP_BOUNCE)))
              .mul(onLip),
          ),
        );
      });

      const lit = workLight(positionWorld, normalWorld)
        .mul(onLip)
        .mul(lighting.mood.lamps.mul(LIP_GAIN));

      return paint
        .mul(lamps.add(lit))
        .add(glow)
        .add(paint.mul(shine).mul(onLip).mul(0.22));
    })();

    // As it is, less than no blue too: see `emberColor`
    this.fragmentNode = vec4(light, 1);
  }
}
