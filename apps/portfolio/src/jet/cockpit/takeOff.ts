import { turnEngines, useEngines } from "../engines";
import { usePower } from "../power";
import { useWeightOnWheels } from "../sensors";
import { flight } from "../settings";
import { type FlyingSeat, takeSeat } from "./seat";
import { showPage, switchTo, useCockpit } from "./useCockpit";

/** Longer than the engines take from cold to full, and in what steps. */
const SPOOL_SECONDS = 120;
const SPOOL_STEP_SECONDS = 0.1;

/** What a pilot has seen to before a fight. */
const SWITCHED_ON = ["arm-guard", "master-arm"] as const;

/**
 * Has the jet be in the air as the page opens, its engines run up and its
 * weapons armed, with nothing left to do on the ground.
 * @returns How to give the seat back
 */
export const takeOff = (seat: FlyingSeat): (() => void) => {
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
  useCockpit.setState({ smallPage: "horizon", message: "" });
  showPage("tactical");

  return leave;
};
