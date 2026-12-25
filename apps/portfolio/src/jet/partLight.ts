import { MathUtils, Vector3 } from "three";
import type { PartPlace } from "./visibleParts";

/** How the hangar and the jet's own lamps light a part, worked out at load. */
export type PartLight = {
  /** Of the hangar's light, what comes to it past the rest of the jet */
  share: number;
  /** The same once the weapon bay is open; left out, it does not change */
  shareWhenOpen?: number;
  /** Of its `share`, what comes to a point of the jet at rest, 0 to 1 */
  shadeAt?: (point: Vector3, normal: Vector3) => number;
  /**
   * The lamps' light on a point of the jet at rest, 0 to 1. With a
   * `shareWhenOpen`, it comes as the bay opens.
   */
  lampAt?: (point: Vector3, normal: Vector3) => number;
};

/**
 * The small lamps under the weapon bay's roof, along one wall and the other by
 * turns, in the jet's frame: each leaves the wall across from it dark.
 */
const BAY_LAMPS = Array.from(
  { length: 10 },
  (_lamp, index) =>
    new Vector3(index % 2 === 0 ? -0.36 : 0.36, -0.24, -3.2 + index * 0.62),
);
/** The same lamps on the shut doors: over their hinges, as when they hang open. */
const DOOR_LAMPS = BAY_LAMPS.map(
  ({ x, z }) => new Vector3(Math.sign(x) * 0.36, -0.72, z),
);
/** How near a lamp a surface has all the light it can have, in metres. */
const LAMP_REACH = 0.28;
/** How fast it fades past that: soon, for the bay to have depths. */
const LAMP_FALLOFF = 4;
/** Of a lamp's light, what comes to a surface off the walls round it. */
const WRAP = 0.2;
/** The doors' insides, by a lamp and between two. */
const DOOR_SPOT = 0.34;
const DOOR_GAP = 0.045;
/** Of that, what bare metal takes: its hinges would be a row of dashes. */
const DOOR_METAL_SHARE = 0.25;

const PAINTED_OUTSIDE = "Airframe_RAM_Grey";
const UNDER_THE_JET = /^(?:GEAR_|DOOR_|BAY_Actuator)/;
const BAY_DOOR = /^DOOR_Bay/;
const BARE_METAL = /^Metal_(?:Steel|Chrome)/;
/** The gear's doors, which stand open under the jet; the others are its skin. */
const GEAR_DOOR = /^DOOR_(?:Main|Nose)Gear/;
/** The ones by the jet's middle, further in its shadow. */
const INNER_DOOR = /^DOOR_(?:MainGearIn(?:Inside)?_|NoseGear)/;
/** Legs and the insides of doors stand in the jet's own shadow. */
const SHADED = 0.72;
/** What a door under the jet has of the strips: as little as its flank. */
const OUTER_DOOR_SHARE = 0.06;
const INNER_DOOR_SHARE = 0.09;
/**
 * None: seen along it, a door that hangs would send back the strips, white, as
 * nothing tells it that the wing is over it. It has the floor's light instead.
 */
const OPEN_BAY_DOOR_SHARE = 0;
/** The floor's light on the paint of a hanging door, by its hinge and its foot. */
const DOOR_HINGE_LIGHT = 0.18;
const DOOR_FOOT_LIGHT = 0.5;
/** How far across a door of the bay goes from the jet's middle to its hinge. */
const BAY_DOOR_METERS = 0.44;
/** The gear's doors hang from one height to the other, and take less of it. */
const GEAR_DOOR_HEIGHTS = { hinge: -0.45, foot: -1.1 };
const GEAR_DOOR_LIGHT = 0.6;
/** The chocks, under the wing: their paint is no brighter than the floor. */
const CHOCKS = /^GEAR_Chocks/;
/** The bay is lit by its lamps, and hardly by the hangar. */
const IN_BAY_SHARE = 0.2;
const BAY_DOOR_INSIDE_SHARE = 0.15;

/** The belly behind the bay, between the engines: where it starts, in metres. */
const TAIL_BELLY = { start: 2.2, end: 3.6 };
/** Out from the jet's middle: past the engines, a wing keeps its light. */
const TAIL_BELLY_SIDE = { start: 1.1, end: 1.7 };
/**
 * Of the hangar's light, what comes to it. It climbs towards the tail, so the
 * strips behind the jet would graze it, had the floor under it not been dark.
 */
const TAIL_BELLY_SHARE = 0.35;

/** Where the strips are from the seat: over it, and before it. */
const TO_STRIPS = new Vector3(-0.3, 0.75, -0.6).normalize();
/** Where the tub is all dark, and where the canopy's light is whole, in metres. */
const DARK_HEIGHT = 0.5;
const LIT_HEIGHT = 1;
/** The main screen, whose glow is weak past an arm's length from it. */
const SCREEN = new Vector3(0, 0.62, -4.4);
const SCREEN_REACH = 0.4;
const SCREEN_LIGHT = 0.4;
const OPEN_COCKPIT_LIGHT = 1;
/** The raised frame's black inside, which the strips graze. */
const CANOPY_FRAME = /^CANOPY_/;
const CANOPY_FRAME_LIGHT = 0.35;
const CANOPY_EDGE_LIGHT = 0.6;

const toLamp = new Vector3();

const lightFrom = (
  lamps: readonly Vector3[],
  point: Vector3,
  normal: Vector3,
): number => {
  let light = 0;

  for (const lamp of lamps) {
    toLamp.subVectors(lamp, point);

    const away = toLamp.length();
    const facing = Math.max(normal.dot(toLamp), 0) / Math.max(away, 1e-4);

    light +=
      (WRAP + (1 - WRAP) * facing) / (1 + (away / LAMP_REACH) ** LAMP_FALLOFF);
  }

  return Math.min(light, 1);
};

/** The strips' light on a point of the cockpit, by way of its canopy. */
export const stripLightAt = (point: Vector3, normal: Vector3): number =>
  Math.max(normal.dot(TO_STRIPS), 0) *
  MathUtils.smoothstep(point.y, DARK_HEIGHT, LIT_HEIGHT);

const screenLightAt = (point: Vector3, normal: Vector3): number => {
  toLamp.subVectors(SCREEN, point);

  const away = toLamp.length();
  const facing = Math.max(normal.dot(toLamp), 0) / Math.max(away, 1e-4);

  return (SCREEN_LIGHT * facing) / (1 + (away / SCREEN_REACH) ** 2);
};

/** The cockpit under a raised canopy: the strips, and its own screens. */
const openCockpitLight: PartLight = {
  share: 1,
  lampAt: (point, normal) =>
    OPEN_COCKPIT_LIGHT * stripLightAt(point, normal) +
    screenLightAt(point, normal),
};

const inBay: PartLight = {
  share: IN_BAY_SHARE,
  lampAt: (point, normal) => lightFrom(BAY_LAMPS, point, normal),
};

/** The inside of the bay's doors, painted or of bare metal. */
const doorInside = (paintShare: number): PartLight => ({
  share: BAY_DOOR_INSIDE_SHARE * paintShare,
  lampAt: (point, normal) =>
    paintShare *
    (DOOR_GAP + (DOOR_SPOT - DOOR_GAP) * lightFrom(DOOR_LAMPS, point, normal)),
});
const doorPaint = doorInside(1);
const doorMetal = doorInside(DOOR_METAL_SHARE);

const canopyFrameLight: PartLight = {
  share: 1,
  lampAt: (_point, normal) =>
    CANOPY_FRAME_LIGHT + CANOPY_EDGE_LIGHT * Math.abs(normal.x),
};

/** What hangs in the bay is lit from above, wherever it hangs. */
export const storeLight: PartLight = {
  share: 0.5,
  lampAt: (_point, normal) => 0.05 + 0.16 * Math.max(normal.y, 0),
};

const floorLight = (awayFromHinge: number): number =>
  MathUtils.lerp(DOOR_HINGE_LIGHT, DOOR_FOOT_LIGHT, awayFromHinge);

/** The outside of the bay's doors. Shut, a door's foot is at the jet's middle. */
const bayDoorOutside: PartLight = {
  share: 1,
  shareWhenOpen: OPEN_BAY_DOOR_SHARE,
  lampAt: ({ x }) =>
    floorLight(MathUtils.clamp(1 - Math.abs(x) / BAY_DOOR_METERS, 0, 1)),
};

/** The outside of the gear's doors, which stand open. */
const gearDoorOutside = (name: string): PartLight => ({
  share: INNER_DOOR.test(name) ? INNER_DOOR_SHARE : OUTER_DOOR_SHARE,
  lampAt: ({ y }) => {
    const { hinge, foot } = GEAR_DOOR_HEIGHTS;

    return (
      GEAR_DOOR_LIGHT * floorLight(MathUtils.smoothstep(-y, -hinge, -foot))
    );
  },
});

const skinLight: PartLight = {
  share: 1,
  shadeAt: ({ x, z }, normal) =>
    MathUtils.lerp(
      1,
      TAIL_BELLY_SHARE,
      MathUtils.smoothstep(z, TAIL_BELLY.start, TAIL_BELLY.end) *
        MathUtils.smoothstep(-normal.y, 0.6, 0.9) *
        (1 -
          MathUtils.smoothstep(
            Math.abs(x),
            TAIL_BELLY_SIDE.start,
            TAIL_BELLY_SIDE.end,
          )),
    ),
};

const chockLight: PartLight = {
  share: 0.08,
  lampAt: (_point, normal) => 0.05 + 0.04 * Math.max(normal.y, 0),
};

/** The light on a part of the jet, by its name, its place and its paint. */
export const lightOn = (
  name: string,
  place: PartPlace,
  material: string,
): PartLight => {
  const isPainted = material === PAINTED_OUTSIDE;

  if (place === "cockpit") return openCockpitLight;
  if (place === "bay") return inBay;
  if (CHOCKS.test(name)) return chockLight;
  if (BAY_DOOR.test(name) && !isPainted) {
    return BARE_METAL.test(material) ? doorMetal : doorPaint;
  }

  if (CANOPY_FRAME.test(name) && !isPainted) return canopyFrameLight;
  if (!isPainted) return { share: UNDER_THE_JET.test(name) ? SHADED : 1 };
  if (BAY_DOOR.test(name)) return bayDoorOutside;

  // Paint is the brightest thing under the jet, unless its shadow is on it
  return GEAR_DOOR.test(name) ? gearDoorOutside(name) : skinLight;
};
