import { Fn, positionWorld, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

/** The walls, the floor and the strips' own level, for they are what gleams. */
const LOWEST = vec3(-18.4, -2.426, -31);
const HIGHEST = vec3(23.6, 4.244, 22);
/** Where the hangar's picture was taken. */
const PICTURE = vec3(0, 0.9, -0.6);

/**
 * Where to look in the picture of the hangar for what a point sees one way:
 * the picture is of one place, and a lamp a few metres off is elsewhere from
 * each. Straight to the box the room is, so a strip lies along the whole skin.
 */
export const roomDirection = Fn(
  ([direction]: [Node<"vec3">]): Node<"vec3"> => {
    const ahead = direction.sign().mul(direction.abs().max(1e-4)).toVar();
    const reaches = LOWEST.sub(positionWorld)
      .div(ahead)
      .max(HIGHEST.sub(positionWorld).div(ahead));
    const reach = reaches.x.min(reaches.y).min(reaches.z);

    return positionWorld.add(ahead.mul(reach)).sub(PICTURE).normalize();
  },
);
