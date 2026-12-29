import { useEffect, useLayoutEffect, useMemo } from "react";
import type { Console } from "@/consoles";
import { useControllers } from "@/deck/controllers";
import { useDeck } from "@/deck/useDeck";
import { useWornAccount } from "@/deck/wornAccount";
import { useWornKeys } from "@/deck/wornKeys";
import { useAccount } from "@/account/useAccount";
import { useStep } from "@/deck/useStep";
import { useHeadset } from "@/headset/useHeadset";
import { onEngineReadings, useEngines } from "../engines";
import { useLoadout } from "../hardpoints";
import { onPowerShown } from "../power";
import { useMeasures, useSensors, useWeightOnWheels } from "../sensors";
import { useThermal } from "../sensors/thermal/useThermal";
import { flight, useJetSettings } from "../settings";
import { useBlueprint } from "../useBlueprint";
import { useBuiltInTests } from "./builtInTest";
import { onEnvironmentShown } from "./environment/environmentLines";
import { paintSmallScreen } from "./paintSmallScreen";
import { paintWideScreen } from "./paintWideScreen";
import { useScreenPower, whileLit } from "./screenPower";
import { useScreenSetup } from "./screenSetup";
import { flyingSeat } from "./seat";
import { useBoardOnScreen } from "./boardOnScreen";
import { pagesInSight, useCockpit } from "./useCockpit";

/** The pages that show where a knob is. */
const KNOB_PAGES = new Set(["lights", "systems"]);

/** The set things a screen shows: the rest changes without a new picture. */
const isShownOtherwise = (
  state: ReturnType<typeof useCockpit.getState>,
  before: ReturnType<typeof useCockpit.getState>,
): boolean =>
  state.page !== before.page ||
  state.panes !== before.panes ||
  state.smallPage !== before.smallPage ||
  state.mapRangeMeters !== before.mapRangeMeters ||
  state.hardpoint !== before.hardpoint ||
  state.switchedOn !== before.switchedOn ||
  state.message !== before.message ||
  (state.knobs !== before.knobs &&
    pagesInSight().some((page) => KNOB_PAGES.has(page)));

const SMALL = whileLit(paintSmallScreen);

/** The pages that show what the engines read, and where the lever is. */
const ENGINE_PAGES = new Set(["systems", "engines", "overview"]);

/** Both screens show the dogfight in some way, and its menu is on the wide one. */
const whenFightChanges = (wide: Console, refresh: () => void) => [
  useDeck.subscribe(({ status, asked, isLeaving }, before) => {
    const isAsBefore =
      status === before.status &&
      asked === before.asked &&
      isLeaving === before.isLeaving;

    if (!isAsBefore) refresh();
  }),
  useStep.subscribe(refresh),
  useControllers.subscribe(refresh),
  // What it changes is told of there too
  useWornKeys.subscribe(refresh),
  useWornAccount.subscribe(refresh),
  useAccount.subscribe(refresh),
  useHeadset.subscribe(refresh),
  useBoardOnScreen.subscribe(() => wide.refresh()),
];

/**
 * Draws both screens again when something they show has changed, for as long
 * as they are in sight, and once when they come into it.
 */
export const useScreenPaints = (
  wide: Console,
  small: Console,
  isSeen: boolean,
): void => {
  const blueprint = useBlueprint();
  const paint = useMemo(
    () => whileLit(paintWideScreen(blueprint)),
    [blueprint],
  );

  useLayoutEffect(() => wide.show(paint), [wide, paint]);
  useLayoutEffect(() => small.show(SMALL), [small]);

  useEffect(() => {
    if (!isSeen) return;

    const refresh = () => {
      wide.refresh();
      small.refresh();
    };
    const stops = [
      ...whenFightChanges(wide, refresh),
      useCockpit.subscribe((state, before) => {
        if (isShownOtherwise(state, before)) refresh();
        if (state.focusedTile !== before.focusedTile) {
          wide.focus(state.focusedTile);
        }
      }),
      useJetSettings.subscribe(refresh),
      useLoadout.subscribe(refresh),
      useScreenSetup.subscribe(refresh),
      useSensors.subscribe(refresh),
      useMeasures.subscribe(refresh),
      useWeightOnWheels.subscribe(refresh),
      useBuiltInTests.subscribe(refresh),
      onEnvironmentShown(() => {
        if (pagesInSight().includes("systems")) wide.refresh();
      }),
      useThermal.subscribe(refresh),
      useEngines.subscribe(refresh),
      onPowerShown(refresh),
      useScreenPower.subscribe(refresh),
      onEngineReadings(() => {
        if (flyingSeat()) return;
        if (ENGINE_PAGES.has(useCockpit.getState().page)) wide.refresh();
      }),
      flight.subscribe(() => {
        // Told each frame in the air, where the pages have a pace of their own
        if (flyingSeat()) return;

        const { page, smallPage } = useCockpit.getState();

        if (ENGINE_PAGES.has(page)) wide.refresh();
        if (smallPage === "systems") small.refresh();
      }),
    ];

    refresh();

    return () => {
      for (const stop of stops) stop();
    };
  }, [wide, small, isSeen]);
};
