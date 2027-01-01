import { Countermeasures, FLARE } from "@aeronautic/countermeasures";
import type { Flight } from "@aeronautic/core";
import { useInstance } from "@aeronautic/core/react";
import { useFrame } from "@react-three/fiber";
import { type FC, useEffect, useRef } from "react";
import { type QualityTier, useQuality } from "@/quality";
import { backdropForEyes } from "../clouds/solidScene";
import type { InFull, Theatre } from "../replay/Theatre";
import { drawsSmoke } from "../vr/wornDetail";
import { keepLit } from "./AirLight";
import { amountsOf } from "./amounts";
import { EXPOSURE } from "./exposure";
import { AT_ONCE } from "./frames";
import { showGlare } from "./showGlare";
import { testDepth } from "./testDepth";

/** Under the tail, one on each side, which take turns: 45° down and outward. */
const DISPENSERS = [
  { at: [-0.9, -0.5, 4.5], direction: [-1, -1, 0] },
  { at: [0.9, -0.5, 4.5], direction: [1, -1, 0] },
] as const;

/** What one press lets go: a string of them, left and right in turn. */
const SALVO = {
  burst: 1,
  salvo: 8,
  salvoIntervalSeconds: 0.06,
  alternate: true,
  payload: "flare",
} as const;

/** What the jet's wake is as strong as: the empty jet of the rules, with some fuel. */
const MASS_KILOGRAMS = 18_000;
const SPAN_METERS = 13.6;
/**
 * The air behind a jet is stirred, far more than a clear day's is: the smoke of a
 * salvo is one soft cloud some seconds later. In still air each flare leaves a cord.
 */
const TURBULENCE = 0.8;
/** Its smoke as magnesia is, whiter than aeronautic has it, and seen through sooner */
const FLARE_BURNT = {
  ...FLARE.mju7,
  smokeExtinctionSquareMetersPerKilogram: 1000,
  smokeAlbedo: 0.9,
};

/**
 * No light on what is round them: by day it hardly shows, and all that is drawn
 * would have to ask for it, also while there is none.
 */
const createFlares = (tier: QualityTier, flight: Flight) => {
  const flares = new Countermeasures({
    dispensers: DISPENSERS,
    flare: FLARE_BURNT,
    quality: { ...amountsOf(tier).flares, chaff: 1, lights: 0 },
    flight,
    exposure: EXPOSURE,
    massKilograms: MASS_KILOGRAMS,
    spanMeters: SPAN_METERS,
    turbulenceSquareMetersPerCubicSecond: TURBULENCE,
    backdrop: backdropForEyes(),
  });

  return { flares, stopLight: keepLit(flares) };
};

type FlaresProps = {
  theatre: Theatre;
  who: InFull;
  flight: Flight;
};

/** Lets the salvos of a jet go, and takes them away with the jet. */
const useSalvos = (
  flares: Countermeasures,
  theatre: Theatre,
  who: InFull,
): void => {
  useEffect(
    () =>
      theatre.listen({
        onCut: () => flares.clear(),
        // They are those of the jet that it was before
        onNearest: () => {
          if (who === "nearest") flares.clear();
        },
        onEvent: (event) => {
          if (event.type !== "decoyReleased") return;
          if (theatre.seatOfSide(event.by) !== theatre.seatOf(who)) return;

          flares.fire(SALVO);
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
  const wasSeen = useRef(false);
  const { flares } = useInstance(
    () => createFlares(tier, flight),
    [tier, flight],
    (made) => {
      made.stopLight();
      made.flares.dispose();
    },
  );

  useSalvos(flares, theatre, who);
  useFrame(() => {
    const { shown, pace } = theatre;
    const { position, attitude, isSeen } = theatre.jetOf(who);
    const { group, glare, smoke } = flares;

    // They are lost in the blast, whose light covers it
    if (wasSeen.current && !isSeen) flares.clear();
    wasSeen.current = isSeen;

    flares.timeScale = pace;
    group.position.subVectors(position, shown.own.position);
    group.quaternion.copy(attitude);
    testDepth(group);
    showGlare(glare);
    // A headset may have no time for it
    smoke.visible = drawsSmoke();
  }, AT_ONCE);

  return <primitive object={flares.group} />;
};
