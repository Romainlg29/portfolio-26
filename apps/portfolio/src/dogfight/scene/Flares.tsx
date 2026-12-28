import {
  Countermeasures,
  CountermeasuresDispenser,
  type CountermeasuresHandle,
} from "@aeronautic/countermeasures/react";
import type { Flight } from "@aeronautic/core";
import { useFrame } from "@react-three/fiber";
import { type FC, type RefObject, useEffect, useRef } from "react";
import type { Group } from "three";
import { useQuality } from "@/quality";
import { isHeadset } from "@/quality/isHeadset";
import type { InFull, Theatre } from "../replay/Theatre";
import { isInVr } from "../vr/useVr";
import { SUN_STRENGTH, useAirLight } from "./AirLight";
import { AT_ONCE } from "./frames";
import { useFlareFlames } from "./useFlareFlames";
import { useFlareSmoke } from "./useFlareSmoke";

/** Under the tail, one on each side, which take turns. */
const DISPENSERS = [
  { position: [-0.9, -0.5, 4.5], direction: [-0.6, -1, 0] },
  { position: [0.9, -0.5, 4.5], direction: [0.6, -1, 0] },
] as const;

/** What one press lets go: a string of them, left and right in turn. */
const SALVO = {
  burst: 1,
  salvo: 8,
  salvoIntervalSeconds: 0.06,
  alternate: true,
  payload: "flare",
} as const;

/** What a full sun gives, in lux, is `SUN_STRENGTH` here. */
const SUN_LUX = 100_000;
const EXPOSURE = SUN_STRENGTH / SUN_LUX;

/**
 * No light on what is round them: by day it hardly shows, and all that is drawn
 * would have to ask for it, also while there is none.
 */
const QUALITY = {
  high: { flares: 128, chaff: 1, lights: 0 },
  medium: { flares: 80, chaff: 1, lights: 0 },
  low: { flares: 40, chaff: 1, lights: 0 },
} as const;

/**
 * The glare reads what is before it, for which each frame's depth is copied:
 * too much for one that is not there. A headset has no such copy, by which it
 * would shine through the cockpit. And in VR it is laid out for one eye: the other
 * would see it beside its flare.
 * @hot
 */
const showGlare = ({ glare, state }: CountermeasuresHandle): void => {
  glare.visible =
    !isInVr() && !isHeadset() && state.burning + state.pending > 0;
};

type FlaresProps = {
  theatre: Theatre;
  who: InFull;
  flight: Flight;
};

/** Lets the salvos of a jet go, and takes them away with the jet. */
const useSalvos = (
  flares: RefObject<CountermeasuresHandle | null>,
  theatre: Theatre,
  who: InFull,
): void => {
  useEffect(
    () =>
      theatre.listen({
        onCut: () => flares.current?.clear(),
        // They are those of the jet that it was before
        onNearest: () => {
          if (who === "nearest") flares.current?.clear();
        },
        onEvent: (event) => {
          if (event.type !== "decoyReleased") return;
          if (theatre.seatOfSide(event.by) !== theatre.seatOf(who)) return;

          flares.current?.fire(SALVO);
        },
      }),
    [flares, theatre, who],
  );
};

/**
 * The flares that a jet lets go, by aeronautic. They are there from the
 * seat too, so they are not of its group.
 */
export const Flares: FC<FlaresProps> = ({ theatre, who, flight }) => {
  const { tier } = useQuality();
  const airLight = useAirLight();
  const group = useRef<Group>(null);
  const flares = useRef<CountermeasuresHandle>(null);
  const wasSeen = useRef(false);
  const smoke = useFlareSmoke(tier, flight, theatre);
  const flames = useFlareFlames(QUALITY[tier].flares);

  useSalvos(flares, theatre, who);
  useFrame(() => {
    const { shown, pace } = theatre;
    const { position, attitude, isSeen } = theatre.jetOf(who);

    // They are lost in the blast, whose light covers it
    if (wasSeen.current && !isSeen) flares.current?.clear();
    wasSeen.current = isSeen;

    if (flares.current) {
      flares.current.timeScale = pace;
      showGlare(flares.current);
      smoke.follow(flares.current, theatre.seatOf(who), theatre);
      flames.follow(flares.current);
    }
    if (!group.current) return;

    group.current.position.subVectors(position, shown.own.position);
    group.current.quaternion.copy(attitude);
  }, AT_ONCE);

  return (
    <>
      <primitive object={smoke} />
      <primitive object={smoke.mesh} />
      <primitive object={flames} />
      <group ref={group}>
        <Countermeasures
          ref={flares}
          flight={flight}
          quality={QUALITY[tier]}
          exposure={EXPOSURE}
          {...airLight}
        >
          {DISPENSERS.map((dispenser) => (
            <CountermeasuresDispenser
              key={dispenser.position[0]}
              {...dispenser}
            />
          ))}
        </Countermeasures>
      </group>
    </>
  );
};
