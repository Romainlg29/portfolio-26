import {
  Countermeasures,
  CountermeasuresDispenser,
  type CountermeasuresHandle,
} from "@aeronautic/countermeasures/react";
import type { Flight } from "@aeronautic/core";
import { useFrame } from "@react-three/fiber";
import { type FC, useEffect, useRef } from "react";
import type { Group } from "three";
import { useQuality } from "@/quality";
import type { Combat } from "../combat/Combat";
import type { Theatre } from "../replay/Theatre";
import { isInVr } from "../vr/useVr";
import { airLight, SUN_STRENGTH } from "./AirLight";
import { AT_ONCE } from "./frames";

/** Under the tail, one on each side: each decoy is one from both. */
const DISPENSERS = [
  { position: [-0.9, -0.5, 4.5], direction: [-0.6, -1, 0] },
  { position: [0.9, -0.5, 4.5], direction: [0.6, -1, 0] },
] as const;

/** What a full sun gives, in lux, is `SUN_STRENGTH` here. */
const SUN_LUX = 100_000;
const EXPOSURE = SUN_STRENGTH / SUN_LUX;

/**
 * No light on what is round them: by day it hardly shows, and all that is drawn
 * would have to ask for it, also while there is none.
 */
const QUALITY = {
  high: { flares: 32, chaff: 1, lights: 0 },
  medium: { flares: 24, chaff: 1, lights: 0 },
  low: { flares: 12, chaff: 1, lights: 0 },
} as const;

/**
 * The glare reads what is before it, for which each frame's depth is copied:
 * too much for one that is not there. It is laid out for one eye, so in a
 * headset the other would see it beside its flare.
 * @hot
 */
const showGlare = ({ glare, state }: CountermeasuresHandle): void => {
  glare.visible = !isInVr() && state.burning + state.pending > 0;
};

type FlaresProps = {
  combat: Combat;
  theatre: Theatre;
  who: "own" | "foe";
  flight: Flight;
};

/**
 * The flares that a jet lets go, by aeronautic. They are there from the
 * seat too, so they are not of its group.
 */
export const Flares: FC<FlaresProps> = ({ combat, theatre, who, flight }) => {
  const { tier } = useQuality();
  const group = useRef<Group>(null);
  const flares = useRef<CountermeasuresHandle>(null);
  const wasSeen = useRef(false);

  useEffect(
    () =>
      theatre.listen({
        onCut: () => flares.current?.clear(),
        onEvent: (event) => {
          if (event.type !== "decoyReleased") return;
          if ((event.by === combat.side) !== (who === "own")) return;

          for (const index of DISPENSERS.keys()) flares.current?.release(index);
        },
      }),
    [combat, theatre, who],
  );

  useFrame(() => {
    const { shown, pace } = theatre;
    const { position, attitude, isSeen } = shown[who];

    // They are lost in the blast, whose light covers it
    if (wasSeen.current && !isSeen) flares.current?.clear();
    wasSeen.current = isSeen;

    if (flares.current) {
      flares.current.timeScale = pace;
      showGlare(flares.current);
    }
    if (!group.current) return;

    group.current.position.subVectors(position, shown.own.position);
    group.current.quaternion.copy(attitude);
  }, AT_ONCE);

  return (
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
  );
};
