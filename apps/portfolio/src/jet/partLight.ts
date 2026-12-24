import { Vector3 } from "three";
import type { PartPlace } from "./visibleParts";

/** How the hangar and the jet's own lamps light a part, worked out at load. */
export type PartLight = {
  /** Of the hangar's light, what comes to it past the rest of the jet */
  share: number;
  /** The lamps' light on a point of the jet at rest, 0 to 1 */
  lampAt?: (point: Vector3, normal: Vector3) => number;
};

/** The small lamps along the top of the weapon bay, in the jet's frame. */
const BAY_LAMPS = [-3.1, -1.6, -0.1, 1.4].map((z) => new Vector3(0, -0.3, z));
/** How near a lamp a surface has all the light it can have, in metres. */
const LAMP_REACH = 0.22;
/** Of a lamp's light, what comes to a surface off the walls round it. */
const WRAP = 0.35;

const PAINTED_OUTSIDE = "Airframe_RAM_Grey";
const UNDER_THE_JET = /^(?:GEAR_|DOOR_|BAY_Actuator)/;
const BAY_DOOR = /^DOOR_Bay_/;
/** Legs and the insides of doors stand in the jet's own shadow. */
const SHADED = 0.72;

const toLamp = new Vector3();

const lampLightAt = (point: Vector3, normal: Vector3): number => {
  let light = 0;

  for (const lamp of BAY_LAMPS) {
    toLamp.subVectors(lamp, point);

    const away = toLamp.length();
    const facing = Math.abs(normal.dot(toLamp)) / Math.max(away, 1e-4);

    light += (WRAP + (1 - WRAP) * facing) / (1 + (away / LAMP_REACH) ** 2);
  }

  return Math.min(light, 1);
};

/** What hangs in the bay is lit from above, wherever it hangs. */
export const storeLight: PartLight = {
  share: 1,
  lampAt: (_point, normal) => 0.08 + 0.22 * Math.max(normal.y, 0),
};

/** The light on a part of the jet, by its name, its place and its paint. */
export const lightOn = (
  name: string,
  place: PartPlace,
  material: string,
): PartLight => {
  const isPainted = material === PAINTED_OUTSIDE;

  if (place === "bay" || (BAY_DOOR.test(name) && !isPainted)) {
    return { share: SHADED, lampAt: lampLightAt };
  }

  return { share: UNDER_THE_JET.test(name) && !isPainted ? SHADED : 1 };
};
