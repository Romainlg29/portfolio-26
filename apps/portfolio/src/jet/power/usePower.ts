import type { Vector3Tuple } from "three";
import { create } from "zustand";
import { playCue } from "@/sound/cues";
import {
  ENGINE_SIDES,
  type EngineSide,
  isEngineLit,
  isTurning,
  useEngines,
} from "../engines";
import { flight } from "../settings";
import { isOnWheels } from "../sensors/weightOnWheels";
import { type AutomaticRun, goOn } from "./automatic";
import type { ChecklistId, PowerAction, PowerStatus } from "./checklist";
import {
  engineNumber,
  hasMainPower,
  hasPower,
  isAuxiliaryRunning,
  isGeneratorOnLine,
  PARKED,
  type PowerState,
  stepPower,
  whyNoStart,
  whyStartLost,
} from "./powerModel";
import { powerShown } from "./powerShown";

type Power = PowerState & {
  /** Whether there is any current: the screens are lit by it */
  isPowered: boolean;
  /** Whether there is more than the battery's: for the radar and the sensors */
  isMainPowered: boolean;
  /** The sequence that throws the switches by itself, while it does */
  automatic: AutomaticRun | null;
  /** The procedure the screens show */
  checklist: ChecklistId;
  /** What the last switch did, or why it did nothing */
  message: string;
};

/** Where the current comes from, and what it is let to. */
export const usePower = create<Power>()(() => ({
  ...PARKED,
  isPowered: true,
  isMainPowered: true,
  automatic: null,
  checklist: "start",
  message: "",
}));

/** Has a component drawn again when what a screen shows of it has changed. */
export const usePowerShown = (): string => usePower(powerShown);

/** The jet's relays are behind the seat, its igniters in the engines. */
const RELAYS_AT: Vector3Tuple = [0, 0.35, -3];
const IGNITERS_AT: Readonly<Record<EngineSide, Vector3Tuple>> = {
  left: [-0.75, 0.05, 6],
  right: [0.75, 0.05, 6],
};

/** What the procedures read, as it is now. */
export const readStatus = (): PowerStatus => ({
  power: usePower.getState(),
  phases: useEngines.getState().phases,
  throttle: flight.values.throttle,
});

const tell = (message: string): void => usePower.setState({ message });

/** Changes the power, and what follows from it. */
const change = (next: Partial<PowerState>): void => {
  const before = usePower.getState();
  const power = { ...before, ...next };
  const isPowered = hasPower(power);
  const isMainPowered = hasMainPower(power);

  if (
    isPowered !== before.isPowered ||
    isMainPowered !== before.isMainPowered
  ) {
    playCue("relay", RELAYS_AT);
  }
  usePower.setState({ ...next, isPowered, isMainPowered });
};

const startEngine = (side: EngineSide): void => {
  const { power, phases, throttle } = readStatus();
  const name = `Engine ${engineNumber(side)}`;
  const refusal = whyNoStart(power, phases, throttle);

  if (isTurning(phases[side])) {
    tell(`${name}: already ${phases[side]}`);
  } else if (refusal !== null) {
    playCue("caution");
    tell(`${name}: ${refusal}`);
  } else {
    useEngines.getState().startEngine(side);
    tell(`${name}: starting`);
  }
};

const stopEngine = (side: EngineSide): void => {
  useEngines.getState().stopEngine(side);
  tell(`Engine ${engineNumber(side)}: running down`);
};

const turnMaster = (isOn: boolean): void => {
  const { phase, stop } = useEngines.getState();

  change({ engineMaster: isOn });
  if (!isOn) stop();
  if (isOn) tell("Engine master on: engines free to start");
  else {
    tell(
      phase === "off"
        ? "Engine master off"
        : "Engine master off: engines running down",
    );
  }
};

const turnBattery = (isOn: boolean): void => {
  playCue("relay", RELAYS_AT);
  change({ battery: isOn });
  tell(`Battery ${isOn ? "on" : "off"}`);
};

const turnExternal = (isOn: boolean): void => {
  change({ externalPower: isOn });
  tell(`External power ${isOn ? "on" : "off"}`);
};

const turnAuxiliary = (isOn: boolean): void => {
  if (isOn && !usePower.getState().isPowered) {
    playCue("caution");
    tell("APU: no power, battery off");

    return;
  }
  change({ auxiliaryPower: isOn });
  tell(isOn ? "APU starting" : "APU running down");
};

/** One of the switches a start needs: nothing follows until a start does. */
const setStartSwitch =
  (next: Partial<PowerState>, message: string, inFlight = message) =>
  (): void => {
    change(next);
    tell(isOnWheels() ? message : inFlight);
  };

const turnGenerator = (side: EngineSide, isOn: boolean) => (): void => {
  const { generatorSwitches, generatorShares } = usePower.getState();
  const isRunning = useEngines.getState().phases[side] === "running";
  const name = `Generator ${engineNumber(side)}`;

  change({
    generatorSwitches: { ...generatorSwitches, [side]: isOn },
    // Off the line at once, and with it perhaps the last of the current
    generatorShares: isOn ? generatorShares : { ...generatorShares, [side]: 0 },
  });

  const state = isRunning ? "coming on line" : "waits for its engine";

  tell(isOn ? `${name} on: ${state}` : `${name} off`);
};

const ACTIONS: Readonly<Record<PowerAction, () => void>> = {
  "battery-on": () => turnBattery(true),
  "battery-off": () => turnBattery(false),
  "external-on": () => turnExternal(true),
  "external-off": () => turnExternal(false),
  "auxiliary-on": () => turnAuxiliary(true),
  "auxiliary-off": () => turnAuxiliary(false),
  "master-on": () => turnMaster(true),
  "master-off": () => turnMaster(false),
  "ignition-on": setStartSwitch({ ignition: true }, "Ignition normal"),
  "ignition-off": setStartSwitch(
    { ignition: false },
    "Ignition off: engines will not light",
    "Ignition off: what runs goes on, what stops stays out",
  ),
  "control-primary": setStartSwitch(
    { engineControl: true },
    "Engine control on primary",
  ),
  "control-secondary": setStartSwitch(
    { engineControl: false },
    "Engine control on secondary: no start on it",
    "Engine control on secondary: slow, and no reheat",
  ),
  "boost-on": setStartSwitch({ fuelBoost: true }, "Fuel boost automatic"),
  "boost-off": setStartSwitch(
    { fuelBoost: false },
    "Fuel boost off: no pressure to start on",
    "Fuel boost off: no reheat, less thrust high up",
  ),
  "left-generator-on": turnGenerator("left", true),
  "left-generator-off": turnGenerator("left", false),
  "right-generator-on": turnGenerator("right", true),
  "right-generator-off": turnGenerator("right", false),
  "left-on": () => startEngine("left"),
  "left-off": () => stopEngine("left"),
  "right-on": () => startEngine("right"),
  "right-off": () => stopEngine("right"),
  "throttle-idle": () => void flight.set({ throttle: 0 }),
  "engines-off": () => {
    useEngines.getState().stop();
    tell("Engines running down");
  },
};

/** Throws a switch by hand, which ends the automatic sequence. */
export const act = (action: PowerAction): void => {
  usePower.setState({ automatic: null });
  ACTIONS[action]();
};

export const showChecklist = (checklist: ChecklistId): void =>
  usePower.setState({ checklist });

const runAutomatic = (id: ChecklistId): void => {
  usePower.setState({
    checklist: id,
    automatic: { id, seconds: 0 },
    message: id === "start" ? "Automatic start" : "Automatic shutdown",
  });
};

/** Whether the engines are on, or a sequence is about to have them on. */
export const areEnginesOn = (): boolean => {
  const { automatic } = usePower.getState();

  return automatic
    ? automatic.id === "start"
    : isTurning(useEngines.getState().phase);
};

/** One press for it all: both engines and what feeds them, by itself. */
export const startEverything = (): void => runAutomatic("start");
export const stopEverything = (): void => runAutomatic("shutdown");

export const switchEverything = (): void => {
  if (areEnginesOn()) stopEverything();
  else startEverything();
};

/** The same as `areEnginesOn`, for what shows it. */
export const useAreEnginesOn = (): boolean => {
  const phase = useEngines((state) => state.phase);
  const sequence = usePower(({ automatic }) => automatic?.id);

  return sequence ? sequence === "start" : isTurning(phase);
};

/** The start that has lost what it needs before the fuel is lit. */
const abandonStarts = (): void => {
  const { power, phases } = readStatus();

  const loss = whyStartLost(power, phases);

  if (loss === null) return;

  for (const side of ENGINE_SIDES) {
    if (phases[side] !== "starting" || isEngineLit(side)) continue;

    useEngines.getState().stopEngine(side);
    playCue("caution");
    tell(`Engine ${engineNumber(side)}: start lost, ${loss}`);
  }
};

const wereLit = { left: false, right: false };

/** The igniters crack as the fuel is lit. */
const hearLightOff = (): void => {
  for (const side of ENGINE_SIDES) {
    const isLit = isEngineLit(side);

    if (isLit && !wereLit[side]) playCue("igniter", IGNITERS_AT[side]);
    wereLit[side] = isLit;
  }
};

const goOnWithSequence = (deltaSeconds: number): void => {
  const { automatic } = usePower.getState();

  if (!automatic) return;

  const { action, run } = goOn(automatic, readStatus(), deltaSeconds);

  usePower.setState({ automatic: run });
  if (action) ACTIONS[action]();
  if (run) return;

  playCue("tone");
  if (automatic.id === "shutdown") tell("Shutdown complete");
  else {
    tell(
      isOnWheels()
        ? "Start-up complete: emitters held, weight on wheels"
        : "Start-up complete",
    );
  }
};

/** Tells of a source as it comes on the line: its relay is heard. */
const tellArrivals = (before: PowerState, after: PowerState): void => {
  const arrived = [
    !isAuxiliaryRunning(before) && isAuxiliaryRunning(after) && "APU running",
    ...ENGINE_SIDES.map(
      (side) =>
        !isGeneratorOnLine(before, side) &&
        isGeneratorOnLine(after, side) &&
        `Engine ${engineNumber(side)}: running, generator on line`,
    ),
  ];

  for (const message of arrived) {
    if (message === false) continue;

    playCue("relay", RELAYS_AT);
    tell(message);
  }
};

/**
 * Has the power follow its switches by a frame. One component of the scene
 * calls it.
 * @returns Whether there is more to come, and so another frame to ask for
 */
export const runPower = (deltaSeconds: number): boolean => {
  const before = usePower.getState();

  goOnWithSequence(deltaSeconds);
  abandonStarts();
  hearLightOff();
  followSources(deltaSeconds);

  return usePower.getState() !== before;
};

/**
 * The same in the air. There the flight rules light the engines, and no
 * starter needs watching.
 */
export const flyPower = (deltaSeconds: number): void =>
  followSources(deltaSeconds);

/** Has the generators and the small turbine come up, or run down. */
const followSources = (deltaSeconds: number): void => {
  const { power, phases } = readStatus();
  const next = stepPower(power, phases, deltaSeconds);

  if (next !== power) {
    tellArrivals(power, next);
    change({
      auxiliaryShare: next.auxiliaryShare,
      generatorShares: next.generatorShares,
    });
  }
};

/** Calls back when something a screen shows of the power has changed. */
export const onPowerShown = (listener: () => void): (() => void) =>
  usePower.subscribe((state, before) => {
    if (powerShown(state) !== powerShown(before)) listener();
  });
