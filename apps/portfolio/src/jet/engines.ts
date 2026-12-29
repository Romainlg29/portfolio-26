import { create } from "zustand";
import { flight } from "./settings";
import { type EngineReadings, TwinSpool } from "./TwinSpool";

export {
  type EngineReadings,
  MAXIMUM_THROTTLE,
  REHEAT_THROTTLE,
} from "./TwinSpool";

/** Off, running up to idle, running, or running down. */
export type EnginePhase = "off" | "starting" | "running" | "stopping";

/** The pilot's left is engine 1, his right engine 2. */
export type EngineSide = "left" | "right";

export const ENGINE_SIDES: readonly EngineSide[] = ["left", "right"];

export type EnginePhases = Readonly<Record<EngineSide, EnginePhase>>;

type Engines = {
  phases: EnginePhases;
  /** Both told as one: starting while either is, then running while either is */
  phase: EnginePhase;
  /**
   * Runs one up to idle, whatever feeds it. The cockpit and the bench ask
   * `jet/power` first, which knows whether it can.
   */
  startEngine: (side: EngineSide) => void;
  /** Runs one down, and brings the lever back with the last. */
  stopEngine: (side: EngineSide) => void;
  /** Runs both engines up to idle. */
  start: () => void;
  /** Runs both engines down, the throttle first. */
  stop: () => void;
  /** Called by what turns it, once it is at idle or at rest */
  settle: (side: EngineSide) => void;
  /** It has stopped by itself in the air, and lights again once it can. */
  flameOut: (side: EngineSide) => void;
};

const MOST_TELLING: readonly EnginePhase[] = [
  "starting",
  "running",
  "stopping",
];

const phaseOfBoth = ({ left, right }: EnginePhases): EnginePhase =>
  MOST_TELLING.find((phase) => left === phase || right === phase) ?? "off";

/** Whether an engine turns by itself, or is about to. */
export const isTurning = (phase: EnginePhase): boolean =>
  phase === "running" || phase === "starting";

/** What a phase becomes, for each thing that can be asked of an engine. */
const STARTED = { off: "starting", stopping: "starting" } as const;
const STOPPED = { starting: "stopping", running: "stopping" } as const;
const SETTLED = { starting: "running", stopping: "off" } as const;
const FLAMED_OUT = { running: "starting" } as const;

/**
 * Whether the engines run. How hard is the flight's `throttle`, 0 to 1.1, which
 * the test bench and the cockpit's lever both move: one lever for the two.
 */
export const useEngines = create<Engines>()((set, get) => {
  const change = (
    side: EngineSide,
    next: Readonly<Partial<Record<EnginePhase, EnginePhase>>>,
  ): void => {
    const { phases } = get();
    const phase = next[phases[side]];

    if (!phase) return;

    const changed = { ...phases, [side]: phase };

    set({ phases: changed, phase: phaseOfBoth(changed) });
  };

  return {
    phases: { left: "off", right: "off" },
    phase: "off",
    startEngine: (side) => change(side, STARTED),
    stopEngine: (side) => {
      const { phases } = get();
      const other = side === "left" ? phases.right : phases.left;

      if (!isTurning(other)) flight.set({ throttle: 0 });
      change(side, STOPPED);
    },
    start: () => {
      for (const side of ENGINE_SIDES) change(side, STARTED);
    },
    stop: () => {
      flight.set({ throttle: 0 });
      for (const side of ENGINE_SIDES) change(side, STOPPED);
    },
    settle: (side) => change(side, SETTLED),
    flameOut: (side) => change(side, FLAMED_OUT),
  };
});

const ZERO_CELSIUS_KELVINS = 273.15;

/** A temperature as a dial shows it. */
export const toCelsius = (kelvins: number): number =>
  kelvins - ZERO_CELSIUS_KELVINS;

const spools = { left: new TwinSpool(), right: new TwinSpool() } as const;

/** Both engines as one, and each. */
export type JetEngineReadings = EngineReadings & {
  left: Readonly<EngineReadings>;
  right: Readonly<EngineReadings>;
};

const readings: JetEngineReadings = {
  ...spools.left.readings,
  left: spools.left.readings,
  right: spools.right.readings,
};

/**
 * What the engines show now, not what the lever asks: `left` and `right`, and
 * over them the mean of the two, but for the hotter exhaust and the fuel both
 * burn. The same objects for good, written in place: a frame may read them.
 */
export const engineReadings: Readonly<JetEngineReadings> = readings;

/** @hot */
const readBoth = (): void => {
  const { left, right } = readings;

  readings.coreShare = (left.coreShare + right.coreShare) / 2;
  readings.fanShare = (left.fanShare + right.fanShare) / 2;
  readings.throttle = (left.throttle + right.throttle) / 2;
  readings.reheatShare = (left.reheatShare + right.reheatShare) / 2;
  readings.exhaustKelvins = Math.max(left.exhaustKelvins, right.exhaustKelvins);
  readings.fuelKilogramsPerSecond =
    left.fuelKilogramsPerSecond + right.fuelKilogramsPerSecond;
};

/** Whether an engine's fuel burns: until then its starter needs air. */
export const isEngineLit = (side: EngineSide): boolean => spools[side].isLit;

/** As often as a dial is worth painting again. */
const DIALS_SECONDS = 0.1;

const listeners = new Set<() => void>();
let secondsSinceDials = 0;

/**
 * Calls back when the readings have changed, ten times a second at most: for a
 * screen that shows them.
 * @returns How to stop
 */
export const onEngineReadings = (listener: () => void): (() => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};

/** Whether any of the afterburner's fuel burns. */
export const isReheatLit = (): boolean => engineReadings.reheatShare > 0;

const DEMANDS = {
  off: "stop",
  starting: "start",
  running: "run",
  stopping: "stop",
} as const;

/**
 * Turns one engine by a frame. Returns whether it came to idle, or to rest.
 * @hot
 */
const turnEngine = (side: EngineSide, deltaSeconds: number): boolean => {
  const { phases, settle } = useEngines.getState();
  const phase = phases[side];
  const spool = spools[side];

  if (phase === "off") return false;

  spool.step(deltaSeconds, DEMANDS[phase], flight.values.throttle);

  const isThere =
    (phase === "starting" && spool.isAtIdle) ||
    (phase === "stopping" && spool.isAtRest);

  if (isThere) settle(side);

  return isThere;
};

const showDials = (): void => {
  secondsSinceDials = 0;
  for (const listener of listeners) listener();
};

/**
 * Turns both engines by a frame. One component of the scene calls it.
 * @hot
 */
export const turnEngines = (deltaSeconds: number): void => {
  if (useEngines.getState().phase === "off") return;

  const isLeftThere = turnEngine("left", deltaSeconds);
  const isRightThere = turnEngine("right", deltaSeconds);

  readBoth();
  secondsSinceDials += deltaSeconds;
  if (!isLeftThere && !isRightThere && secondsSinceDials < DIALS_SECONDS) {
    return;
  }

  showDials();
};

/**
 * An engine in the air has gone out once it turns slower than this, from
 * 0 to 1. A gust may cut its fuel for a moment, and it goes on: its generator
 * does so until then too, as `DRIVES` in `crates/combat/src/systems.rs` has it.
 */
const FLAMED_OUT_BELOW = 0.6;

/** Has the phase of an engine go with how fast the flight rules have it turn. */
const followTurning = (side: EngineSide, turning: number): void => {
  const { phases, settle, flameOut } = useEngines.getState();
  const phase = phases[side];

  if (phase === "stopping" && turning <= 0) settle(side);
  else if (phase === "starting" && turning >= 1) settle(side);
  else if (phase === "running" && turning < FLAMED_OUT_BELOW) flameOut(side);
};

/**
 * The same in the air, where the flight rules say how fast each engine turns,
 * from 0 to 1: a switch only asks. The dials are those of engines that run, and
 * whoever shows them takes the share of each.
 * @hot
 */
export const flyEngines = (
  turning: readonly [left: number, right: number],
  deltaSeconds: number,
): void => {
  followTurning("left", turning[0]);
  followTurning("right", turning[1]);
  for (const side of ENGINE_SIDES) {
    spools[side].step(deltaSeconds, "run", flight.values.throttle);
  }
  readBoth();
  secondsSinceDials += deltaSeconds;
  if (secondsSinceDials >= DIALS_SECONDS) showDials();
};
