import { isTurning, useEngines } from "../engines";
import {
  act,
  areEnginesOn,
  type PowerAction,
  type PowerStatus,
  readStatus,
  startEverything,
  usePower,
} from "../power";
import type { ControlId } from "./controls";
import { isOn, say, showPage, switchTo } from "./useCockpit";

/** A switch of the cockpit that stands as the jet's power does. */
type PowerSwitch = {
  id: ControlId;
  isSet: (status: PowerStatus) => boolean;
  on: PowerAction;
  off: PowerAction;
};

const SWITCHES: readonly PowerSwitch[] = [
  {
    id: "battery",
    isSet: ({ power }) => power.battery,
    on: "battery-on",
    off: "battery-off",
  },
  {
    id: "external-power",
    isSet: ({ power }) => power.externalPower,
    on: "external-on",
    off: "external-off",
  },
  {
    id: "auxiliary-power",
    isSet: ({ power }) => power.auxiliaryPower,
    on: "auxiliary-on",
    off: "auxiliary-off",
  },
  {
    id: "engine-master",
    isSet: ({ power }) => power.engineMaster,
    on: "master-on",
    off: "master-off",
  },
  {
    id: "ignition",
    isSet: ({ power }) => power.ignition,
    on: "ignition-on",
    off: "ignition-off",
  },
  {
    id: "engine-control",
    isSet: ({ power }) => power.engineControl,
    on: "control-primary",
    off: "control-secondary",
  },
  {
    id: "fuel-boost",
    isSet: ({ power }) => power.fuelBoost,
    on: "boost-on",
    off: "boost-off",
  },
  {
    id: "first-generator",
    isSet: ({ power }) => power.generatorSwitches.left,
    on: "left-generator-on",
    off: "left-generator-off",
  },
  {
    id: "second-generator",
    isSet: ({ power }) => power.generatorSwitches.right,
    on: "right-generator-on",
    off: "right-generator-off",
  },
  {
    id: "first-engine",
    isSet: ({ phases }) => isTurning(phases.left),
    on: "left-on",
    off: "left-off",
  },
  {
    id: "second-engine",
    isSet: ({ phases }) => isTurning(phases.right),
    on: "right-on",
    off: "right-off",
  },
];

/** How long a switch that did nothing stays where it was thrown. */
const SPRINGS_BACK_MILLISECONDS = 260;

/** The bench and the automatic sequence throw them too: as if by hand here. */
const mirrorPower = (): void => {
  const status = readStatus();

  for (const { id, isSet } of SWITCHES) {
    if (isOn(id) !== isSet(status)) switchTo(id, isSet(status));
  }
};

const throwSwitch =
  ({ id, isSet, on, off }: PowerSwitch) =>
  (): void => {
    const wasSet = isSet(readStatus());

    act(wasSet ? off : on);
    say(usePower.getState().message);
    if (isSet(readStatus()) !== wasSet) return;

    // One the jet refused goes back by itself
    switchTo(id, !wasSet);
    setTimeout(mirrorPower, SPRINGS_BACK_MILLISECONDS);
  };

const startBoth = (): void => {
  if (areEnginesOn()) say("Engine start: already started");
  else startEverything();
  // Which ticks as it goes
  showPage("checklist");
};

/** What a press on each of them does. */
export const powerActions: readonly (readonly [ControlId, () => void])[] = [
  ...SWITCHES.map((entry) => [entry.id, throwSwitch(entry)] as const),
  ["engine-start", startBoth],
];

mirrorPower();
useEngines.subscribe(mirrorPower);
usePower.subscribe((state, before) => {
  mirrorPower();
  if (state.message !== before.message) say(state.message);
});
