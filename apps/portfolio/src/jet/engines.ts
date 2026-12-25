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

type Engines = {
  phase: EnginePhase;
  /** Runs both engines up to idle. */
  start: () => void;
  /** Runs both engines down, the throttle first. */
  stop: () => void;
  /** Called by what turns them, once they are at idle or at rest */
  settle: () => void;
};

/**
 * Whether the engines run. How hard is the flight's `throttle`, 0 to 1.1, which
 * the test bench and the cockpit's lever both move.
 */
export const useEngines = create<Engines>()((set) => ({
  phase: "off",
  start: () =>
    set(({ phase }) => ({
      phase: phase === "off" || phase === "stopping" ? "starting" : phase,
    })),
  stop: () => {
    flight.set({ throttle: 0 });
    set(({ phase }) => ({
      phase: phase === "off" ? "off" : "stopping",
    }));
  },
  settle: () =>
    set(({ phase }) => ({
      phase:
        phase === "starting" ? "running" : phase === "stopping" ? "off" : phase,
    })),
}));

const ZERO_CELSIUS_KELVINS = 273.15;

/** A temperature as a dial shows it. */
export const toCelsius = (kelvins: number): number =>
  kelvins - ZERO_CELSIUS_KELVINS;

const engines = new TwinSpool();

/**
 * What each engine shows now, not what the lever asks. The same object for
 * good, written in place: a frame may read it.
 */
export const engineReadings: Readonly<EngineReadings> = engines.readings;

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

const DEMANDS = {
  off: "stop",
  starting: "start",
  running: "run",
  stopping: "stop",
} as const;

/**
 * Turns both engines by a frame. One component of the scene calls it.
 * @hot
 */
export const turnEngines = (deltaSeconds: number): void => {
  const { phase, settle } = useEngines.getState();

  if (phase === "off") return;

  engines.step(deltaSeconds, DEMANDS[phase], flight.values.throttle);
  secondsSinceDials += deltaSeconds;

  const isThere =
    (phase === "starting" && engines.isAtIdle) ||
    (phase === "stopping" && engines.isAtRest);

  if (isThere) settle();
  if (!isThere && secondsSinceDials < DIALS_SECONDS) return;

  secondsSinceDials = 0;
  for (const listener of listeners) listener();
};
