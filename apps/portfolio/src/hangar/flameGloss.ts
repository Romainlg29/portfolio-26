import {
  cameraPosition,
  dot,
  exp2,
  float,
  Fn,
  If,
  length,
  mix,
  positionWorld,
  smoothstep,
  vec2,
  vec3,
} from "three/tsl";
import type { Node } from "three/webgpu";
import { emberColor } from "./emberColor";
import { flameColors } from "./flameColors";
import { FLAME, flameUniforms } from "./flameLines";
import { fireStrength, TUNNEL } from "./tunnelFire";

/** How wide a flame's image is on a floor that is wet, not polished. */
const FLAME_WIDTH_METERS = 0.3;
const FLAME_ENERGY = 1.1;
/** Its ends, softer the farther the floor draws them out. */
const ENDS_METERS = 0.7;
/** The lip of the tunnel, and what is seen into it past that. */
const RING = { radius: 1.86, width: 0.3, energy: 0.13, inside: 0.07 } as const;
/** Ahead of this the jet itself stands between the floor and its flames. */
const HIDDEN_METERS = 6.6;
const SEEN_METERS = 8.4;
/** Past the frame, and past its sides, it dies away. */
const BEFORE_METERS = TUNNEL.mouthMeters - 0.6;
const BEHIND_METERS = TUNNEL.mouthMeters + 0.3;
const BY_FRAME_METERS = 1.9;
const PAST_FRAME_METERS = 3.4;
/** A floor seen flat sends back more: of its share when seen from above. */
const GRAZING_GAIN = 2.2;

/** One flame's image, where a ray from the floor passes its line. */
const streakOf = (
  place: Node<"vec3">,
  ray: Node<"vec3">,
  aside: number,
  meters: Node<"float">,
): Node<"float"> => {
  const to = vec2(aside, FLAME.heightMeters).sub(place.xy);
  const flat = dot(ray.xy, ray.xy).max(1e-4);
  const reach = dot(to, ray.xy).div(flat);
  const missed = length(to.sub(ray.xy.mul(reach)));
  const behindExit = place.z.add(ray.z.mul(reach)).sub(FLAME.exitMeters);

  return exp2(missed.div(FLAME_WIDTH_METERS).pow2().negate())
    .mul(smoothstep(-ENDS_METERS, ENDS_METERS, behindExit))
    .mul(
      smoothstep(meters.sub(ENDS_METERS), meters.add(ENDS_METERS), behindExit)
        .mul(0.7)
        .oneMinus(),
    );
};

/** The mouth's image: the ring of its hot lip, and the fire seen in it. */
const mouthOf = (place: Node<"vec3">, ray: Node<"vec3">) => {
  const reach = float(TUNNEL.mouthMeters).sub(place.z).div(ray.z.max(0.05));
  const hit = place.xy.add(ray.xy.mul(reach));
  const radius = length(hit.sub(vec2(0, TUNNEL.heightMeters)));
  const lip = exp2(radius.sub(RING.radius).div(RING.width).pow2().negate());
  const isAhead = smoothstep(0, 0.4, reach);

  return {
    lip: lip.mul(RING.energy).mul(isAhead),
    fire: smoothstep(RING.radius, 0.4, radius).mul(RING.inside).mul(isAhead),
  };
};

/**
 * What a level floor mirrors of the flames and the tunnel's mouth, worked out:
 * the drawn reflection holds back all that shines like a lamp, and has no
 * shape of a flame left. With the engines off it costs a comparison.
 * @param wave How far its unevenness turns the image, across and down
 */
export const flameGloss = (wave: Node<"vec2">): Node<"vec3"> =>
  Fn(() => {
    const shown = vec3(0).toVar();
    const place = positionWorld.toVar();
    const bent = wave.toVar();
    const toEye = cameraPosition.sub(place).normalize().toVar();

    If(fireStrength.greaterThan(0), () => {
      const ray = vec3(
        toEye.x.negate().add(bent.x),
        toEye.y,
        toEye.z.negate().add(bent.y),
      )
        .normalize()
        .toVar();
      const { leftMeters, rightMeters } = flameUniforms;
      const flames = streakOf(place, ray, -FLAME.asideMeters, leftMeters)
        .add(streakOf(place, ray, FLAME.asideMeters, rightMeters))
        .mul(FLAME_ENERGY);
      const mouth = mouthOf(place, ray);
      const grazing = toEye.y.oneMinus().pow(3).mul(GRAZING_GAIN).add(1);

      const share = smoothstep(HIDDEN_METERS, SEEN_METERS, place.z)
        .mul(smoothstep(BEHIND_METERS, BEFORE_METERS, place.z))
        // Beside the tunnel's frame the floor goes on
        .mul(smoothstep(PAST_FRAME_METERS, BY_FRAME_METERS, place.x.abs()))
        .mul(grazing)
        .mul(fireStrength);
      const ofFire = flames.add(mouth.fire).mul(share).toVar();
      const all = mouth.lip.mul(share).add(ofFire).toVar();
      const { inFloor, inFloorBright } = flameColors;

      // The mouth's steel keeps its own colour: only the fire has the fuel's
      shown.assign(
        mix(
          emberColor(all),
          inFloor.add(inFloorBright.mul(all)).mul(all),
          ofFire.div(all.max(1e-6)),
        ),
      );
    });

    return shown;
  })();
