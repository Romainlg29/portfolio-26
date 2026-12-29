import { turnEngines, useEngines } from "../engines";
import { usePower } from "../power";
import { useSensors, useWeightOnWheels } from "../sensors";
import { flight } from "../settings";
import { type FlyingSeat, takeSeat } from "./seat";
import { chooseFight, type FightKind, screenSetup } from "./screenSetup";
import { showPage, switchTo, useCockpit } from "./useCockpit";

/** Longer than the engines take from cold to full, and in what steps. */
const SPOOL_SECONDS = 120;
const SPOOL_STEP_SECONDS = 0.1;

/** What a pilot has seen to before a fight. */
const SWITCHED_ON = ["arm-guard", "master-arm"] as const;

/** Puts the screens as they were set in the hangar, for a fight to begin. */
export const openScreens = (fight: FightKind): void => {
  chooseFight(fight);

  const { pages, panes, smallPage, scaleMeters } = screenSetup();

  useSensors.setState({ scaleMeters });
  useCockpit.setState({ smallPage, message: "", panes });
  showPage(panes[0] ?? pages[0]!);
};

/**
 * Has the jet be in the air as the page opens, its engines run up and its
 * weapons armed, with nothing left to do on the ground.
 * @returns How to give the seat back
 */
export const takeOff = (seat: FlyingSeat, fight: FightKind): (() => void) => {
  const leave = takeSeat(seat);

  useWeightOnWheels.setState({ isOnWheels: false });
  flight.set({ gear: 0, throttle: 1 });
  usePower.setState({
    battery: true,
    externalPower: false,
    engineMaster: true,
    generatorShares: { left: 1, right: 1 },
  });
  useEngines.setState({
    // Only a starter lights a cold engine, and it then runs by itself
    phases: { left: "starting", right: "starting" },
    phase: "starting",
  });
  for (let run = 0; run < SPOOL_SECONDS; run += SPOOL_STEP_SECONDS) {
    turnEngines(SPOOL_STEP_SECONDS);
  }
  for (const id of SWITCHED_ON) switchTo(id, true);
  openScreens(fight);

  return leave;
};
