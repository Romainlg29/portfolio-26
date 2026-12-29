import { turnEngines, useEngines } from "../engines";
import { usePower } from "../power";
import { useSensors, useWeightOnWheels } from "../sensors";
import { flight } from "../settings";
import type { ControlId } from "./controlRow";
import { settleEnvironment } from "./environment/useEnvironment";
import { onSwitches, switchesThrown } from "./jetSwitches";
import { type FlyingSeat, takeSeat } from "./seat";
import { chooseFight, type FightKind, screenSetup } from "./screenSetup";
import { trimOf } from "./trim";
import { isOn, showPage, switchTo, useCockpit } from "./useCockpit";

/** Longer than the engines take from cold to full, and in what steps. */
const SPOOL_SECONDS = 120;
const SPOOL_STEP_SECONDS = 0.1;

/** What a pilot has seen to before a fight. */
const SWITCHED_ON: readonly ControlId[] = [
  "arm-guard",
  "master-arm",
  "oxygen",
  "oxygen-supply",
  "air-conditioning",
  "pressurization",
  "suit-vent",
  "defog",
  "anti-ice",
];
/** And what stays off until it is wanted. */
const SWITCHED_OFF: readonly ControlId[] = [
  "engine-guard",
  "fuel-guard",
  "fuel-dump",
  "jettison-guard",
  "jettison",
  "gear",
  "autopilot",
  "air-brake-switch",
  "jammer",
  "laser",
  "chaff",
  "flares",
  "oxygen-emergency",
];
const KNOBS = {
  "trim-roll": 0.5,
  "trim-yaw": 0.5,
  "cabin-temperature": 0.45,
  "oxygen-flow": 0.65,
  "oxygen-mixture": 0.4,
} as const;
/** Off a cold jet's battery, all of it on the engines' own current. */
const POWER = {
  battery: true,
  externalPower: false,
  auxiliaryPower: false,
  auxiliaryShare: 0,
  engineMaster: true,
  ignition: true,
  engineControl: true,
  fuelBoost: true,
  generatorSwitches: { left: true, right: true },
  generatorShares: { left: 1, right: 1 },
  isPowered: true,
  isMainPowered: true,
  automatic: null,
} as const;

/** Puts every switch where a fight begins with it. */
const setSwitches = (): void => {
  useEngines.setState({
    phases: { left: "running", right: "running" },
    phase: "running",
  });
  usePower.setState(POWER);
  useCockpit.setState(({ switchedOn, knobs }) => {
    const switched = new Set([...switchedOn, ...SWITCHED_ON]);

    for (const id of SWITCHED_OFF) switched.delete(id);

    return { switchedOn: switched, knobs: { ...knobs, ...KNOBS } };
  });
  settleEnvironment();
};

/**
 * Puts the switches where they belong, and the screens as they were set in the
 * hangar, for a fight to begin.
 */
export const openScreens = (fight: FightKind): void => {
  chooseFight(fight);
  setSwitches();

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
  const leaveSeat = takeSeat(seat);

  useWeightOnWheels.setState({ isOnWheels: false });
  flight.set({ gear: 0, throttle: 1 });
  useEngines.setState({
    // Only a starter lights a cold engine, and it then runs by itself
    phases: { left: "starting", right: "starting" },
    phase: "starting",
  });
  for (let run = 0; run < SPOOL_SECONDS; run += SPOOL_STEP_SECONDS) {
    turnEngines(SPOOL_STEP_SECONDS);
  }
  openScreens(fight);

  const tell = (): void => {
    const { knobs, switchedOn } = useCockpit.getState();
    const { isPowered } = usePower.getState();

    seat.throwSwitches(switchesThrown());
    seat.trim({
      roll: trimOf(knobs["trim-roll"]),
      yaw: trimOf(knobs["trim-yaw"]),
    });
    // The trigger is a wire to a computer, which wants current
    seat.arm(isPowered && switchedOn.has("master-arm"));
  };
  const stops = [onSwitches(tell), usePower.subscribe(tell)];

  tell();

  return () => {
    for (const stop of stops) stop();
    for (const id of SWITCHED_OFF) if (isOn(id)) switchTo(id, false);
    leaveSeat();
  };
};
