import { oxygenPercentAt } from "./environment/environmentModel";
import { useEnvironment } from "./environment/useEnvironment";
import type { ControlId } from "./controlRow";
import { useCockpit } from "./useCockpit";

/** How far each has run up, or out, from 0 to 1. */
export type JetSystems = {
  engines: [left: number, right: number];
  auxiliary: number;
  gear: number;
  ice: number;
  /** How far the bay's doors stand open */
  bay: number;
  /** From 1 to 0, where it is jammed by the wind of too much speed */
  gearWholeness: number;
  bayWholeness: number;
  /** The nose leg, the left and the right one. At 0 it has broken off */
  legs: [nose: number, left: number, right: number];
  /** And their tyres, which have burst at 0 */
  tyres: [nose: number, left: number, right: number];
};

/** The bits of `Switches` in `crates/combat/src/systems.rs`, in its order. */
const SWITCHES = [
  "leftEngineOff",
  "rightEngineOff",
  "masterOff",
  "ignitionOff",
  "secondaryControl",
  "boostOff",
  "leftGeneratorOff",
  "rightGeneratorOff",
  "batteryOff",
  "auxiliaryOn",
  "dumpsFuel",
  "gearDown",
  "antiIceOff",
  "cabinOpen",
  "oxygenOff",
  "suitOff",
  "jams",
  "laserOn",
  "jettisons",
] as const;

export type JetSwitch = (typeof SWITCHES)[number];

/** Below this, what is breathed is hardly more than the air outside. */
const LEAN_PERCENT = 30;
/** With less of its travel than this the regulator is shut. */
const SHUT_FLOW = 0.02;
/** From here on a pilot rests badly: a warm cabin, or no fan in the suit. */
const HOT_SUIT_CELSIUS = 30;

/** Whether what the pilot breathes is more than the cabin's own air. */
const hasOxygen = (): boolean => {
  const { switchedOn, knobs } = useCockpit.getState();

  if (switchedOn.has("oxygen-emergency")) return true;

  return (
    switchedOn.has("oxygen") &&
    switchedOn.has("oxygen-supply") &&
    (knobs["oxygen-flow"] ?? 1) > SHUT_FLOW &&
    oxygenPercentAt(knobs["oxygen-mixture"] ?? 1) > LEAN_PERCENT
  );
};

const readSwitches = (): Readonly<Record<JetSwitch, boolean>> => {
  const { switchedOn } = useCockpit.getState();
  const isOn = (id: ControlId): boolean => switchedOn.has(id);

  return {
    leftEngineOff: !isOn("first-engine"),
    rightEngineOff: !isOn("second-engine"),
    masterOff: !isOn("engine-master"),
    ignitionOff: !isOn("ignition"),
    secondaryControl: !isOn("engine-control"),
    boostOff: !isOn("fuel-boost"),
    leftGeneratorOff: !isOn("first-generator"),
    rightGeneratorOff: !isOn("second-generator"),
    batteryOff: !isOn("battery"),
    auxiliaryOn: isOn("auxiliary-power"),
    dumpsFuel: isOn("fuel-dump"),
    gearDown: isOn("gear"),
    antiIceOff: !isOn("anti-ice"),
    cabinOpen: !isOn("pressurization") || !isOn("air-conditioning"),
    oxygenOff: !hasOxygen(),
    suitOff: useEnvironment.getState().suitCelsius > HOT_SUIT_CELSIUS,
    jams: isOn("jammer"),
    laserOn: isOn("laser"),
    jettisons: isOn("jettison"),
  };
};

/** Whether a switch is not as a fight begins with it. */
export const isThrown = (name: JetSwitch): boolean => readSwitches()[name];

/** What the jet's own rules are told of the cockpit: 0 as a fight begins. */
export const switchesThrown = (): number => {
  const switches = readSwitches();

  return SWITCHES.reduce(
    (thrown, name, bit) => (switches[name] ? thrown | (1 << bit) : thrown),
    0,
  );
};

/** Calls back each time that the cockpit's switches may stand otherwise. */
export const onSwitches = (listener: () => void): (() => void) => {
  const stops = [
    useCockpit.subscribe((state, before) => {
      if (
        state.switchedOn !== before.switchedOn ||
        state.knobs !== before.knobs
      ) {
        listener();
      }
    }),
    useEnvironment.subscribe(listener),
  ];

  return () => {
    for (const stop of stops) stop();
  };
};
