import { Vector3 } from "three";
import type { PartPlace } from "./visibleParts";

/** How the hangar and the jet's own lamps light a part, worked out at load. */
export type PartLight = {
  /** Of the hangar's light, what comes to it past the rest of the jet */
  share: number;
  /** The same once the weapon bay is open; left out, it does not change */
  shareWhenOpen?: number;
  /** The lamps' light on a point of the jet at rest, 0 to 1 */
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
/** How near a lamp a surface has all the light it can have, in metres. */
const LAMP_REACH = 0.32;
/** How fast it fades past that: soon, for the bay to have depths. */
const LAMP_FALLOFF = 3;
/** Of a lamp's light, what comes to a surface off the walls round it. */
const WRAP = 0.12;

const PAINTED_OUTSIDE = "Airframe_RAM_Grey";
const UNDER_THE_JET = /^(?:GEAR_|DOOR_|BAY_Actuator)/;
const BAY_DOOR = /^DOOR_Bay/;
/** The gear's doors, which stand open under the jet; the others are its skin. */
const GEAR_DOOR = /^DOOR_(?:Main|Nose)Gear/;
/** The ones by the jet's middle, further in its shadow. */
const INNER_DOOR = /^DOOR_(?:MainGearIn(?:Inside)?_|NoseGear)/;
/** Legs and the insides of doors stand in the jet's own shadow. */
const SHADED = 0.72;
/** What a door under the jet has of the strips: as little as its flank. */
const OUTER_DOOR_SHARE = 0.06;
const INNER_DOOR_SHARE = 0.09;
const OPEN_BAY_DOOR_SHARE = 0.03;
/** The bay is lit by its lamps, and hardly by the hangar. */
const IN_BAY_SHARE = 0.2;
const BAY_DOOR_INSIDE_SHARE = 0.15;

const toLamp = new Vector3();

const lampLightAt = (point: Vector3, normal: Vector3): number => {
  let light = 0;

  for (const lamp of BAY_LAMPS) {
    toLamp.subVectors(lamp, point);

    const away = toLamp.length();
    const facing = Math.max(normal.dot(toLamp), 0) / Math.max(away, 1e-4);

    light +=
      (WRAP + (1 - WRAP) * facing) / (1 + (away / LAMP_REACH) ** LAMP_FALLOFF);
  }

  return Math.min(light, 1);
};

/** What hangs in the bay is lit from above, wherever it hangs. */
export const storeLight: PartLight = {
  share: 0.5,
  lampAt: (_point, normal) => 0.05 + 0.16 * Math.max(normal.y, 0),
};

/** Paint is the brightest thing under the jet, unless the jet's shadow is on it. */
const paintedShareOf = (name: string): number => {
  if (!GEAR_DOOR.test(name)) return 1;

  return INNER_DOOR.test(name) ? INNER_DOOR_SHARE : OUTER_DOOR_SHARE;
};

/** The light on a part of the jet, by its name, its place and its paint. */
export const lightOn = (
  name: string,
  place: PartPlace,
  material: string,
): PartLight => {
  const isPainted = material === PAINTED_OUTSIDE;

  if (place === "bay") return { share: IN_BAY_SHARE, lampAt: lampLightAt };
  if (BAY_DOOR.test(name) && !isPainted) {
    return { share: BAY_DOOR_INSIDE_SHARE, lampAt: lampLightAt };
  }

  if (!isPainted) return { share: UNDER_THE_JET.test(name) ? SHADED : 1 };
  if (BAY_DOOR.test(name)) {
    return { share: 1, shareWhenOpen: OPEN_BAY_DOOR_SHARE };
  }

  return { share: paintedShareOf(name) };
};
