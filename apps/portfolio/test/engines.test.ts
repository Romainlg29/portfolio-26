import { describe, expect, it } from "vitest";
import { exitMeters } from "@/jet/engine/nozzleExits";
import {
  engineReadings,
  onEngineReadings,
  turnEngines,
  useEngines,
} from "@/jet/engines";
import { flight } from "@/jet/settings";
import { type EngineDemand, TwinSpool } from "@/jet/TwinSpool";

/** Turns an engine until something is true, and gives how long it took. */
const secondsUntil = (
  engine: TwinSpool,
  demand: EngineDemand,
  lever: number,
  isTrue: () => boolean,
): number => {
  let seconds = 0;

  while (!isTrue() && seconds < 60) {
    engine.step(1 / 60, demand, lever);
    seconds += 1 / 60;
  }

  return seconds;
};

const started = (): TwinSpool => {
  const engine = new TwinSpool();

  secondsUntil(engine, "start", 0, () => engine.isAtIdle);

  return engine;
};

describe("a twin-spool engine", () => {
  it("comes to idle in about four seconds, hottest as the fuel is lit", () => {
    const engine = new TwinSpool();
    let hottest = 0;
    const seconds = secondsUntil(engine, "start", 0, () => {
      hottest = Math.max(hottest, engine.readings.exhaustKelvins);

      return engine.isAtIdle;
    });

    engine.step(3, "run", 0);

    expect(seconds).toBeGreaterThan(3);
    expect(seconds).toBeLessThan(5.5);
    expect(hottest).toBeGreaterThan(engine.readings.exhaustKelvins + 60);
    expect(engine.readings.fuelKilogramsPerSecond).toBeGreaterThan(0);
  });

  it("does not follow the lever before it runs", () => {
    const engine = started();

    engine.step(5, "start", 1.1);

    expect(engine.readings.throttle).toBeLessThan(0.05);
    expect(engine.readings.reheatShare).toBe(0);
  });

  it("follows the lever late, its fan behind its core", () => {
    const engine = started();

    engine.step(0.5, "run", 1);

    expect(engine.readings.throttle).toBeLessThan(0.3);

    const seconds = secondsUntil(
      engine,
      "run",
      1,
      () => engine.readings.throttle > 0.98,
    );

    expect(seconds).toBeGreaterThan(1);
    expect(seconds).toBeLessThan(5);
    expect(engine.readings.reheatShare).toBe(0);
  });

  it("lights the afterburner only once the fan is up", () => {
    const engine = started();
    let fanAtLight = 0;

    secondsUntil(engine, "run", 1.1, () => {
      fanAtLight = engine.readings.fanShare;

      return engine.readings.reheatShare > 0;
    });
    expect(fanAtLight).toBeGreaterThan(0.9);

    engine.step(6, "run", 1.1);
    expect(engine.readings.throttle).toBeCloseTo(1.1, 2);
    expect(engine.readings.exhaustKelvins).toBeGreaterThan(1900);

    engine.step(6, "run", 1.05);
    expect(engine.readings.reheatShare).toBeCloseTo(0.5, 2);
  });
});

describe("a twin-spool engine, over time", () => {
  it("runs down to rest, and cools", () => {
    const engine = started();

    engine.step(8, "run", 1.1);

    const seconds = secondsUntil(engine, "stop", 0, () => engine.isAtRest);

    expect(seconds).toBeLessThan(12);
    expect(engine.readings.coreShare).toBe(0);
    expect(engine.readings.fuelKilogramsPerSecond).toBe(0);
    expect(engine.readings.reheatShare).toBe(0);
  });

  it("does the same in one long frame as in many short ones", () => {
    const smooth = started();
    const halting = started();

    secondsUntil(smooth, "run", 0.8, () => false);
    for (let i = 0; i < 1200; i += 1) halting.step(0.05, "run", 0.8);

    expect(halting.readings.throttle).toBeCloseTo(smooth.readings.throttle, 3);
  });
});

describe("the jet's engines", () => {
  const phaseOf = () => useEngines.getState().phase;
  const turnFor = (seconds: number): void => {
    for (let i = 0; i < seconds * 60; i += 1) turnEngines(1 / 60);
  };

  it("start, run and stop, and tell the dials", () => {
    let calls = 0;
    const stop = onEngineReadings(() => {
      calls += 1;
    });

    turnFor(1);
    expect(calls).toBe(0);

    useEngines.getState().start();
    expect(phaseOf()).toBe("starting");
    turnFor(6);
    expect(phaseOf()).toBe("running");
    expect(calls).toBeGreaterThan(40);
    expect(calls).toBeLessThan(75);

    flight.set({ throttle: 1.1 });
    useEngines.getState().stop();
    expect(flight.values.throttle).toBe(0);
    turnFor(14);
    expect(phaseOf()).toBe("off");
    stop();
  });

  it("run apart, each with its own fire", () => {
    const { startEngine, stopEngine } = useEngines.getState();

    startEngine("left");
    turnFor(6);
    expect(useEngines.getState().phases).toEqual({
      left: "running",
      right: "off",
    });
    flight.set({ throttle: 1.1 });
    turnFor(8);
    expect(engineReadings.left.reheatShare).toBe(1);
    expect(engineReadings.right.reheatShare).toBe(0);
    expect(engineReadings.right.coreShare).toBe(0);
    expect(engineReadings.reheatShare).toBe(0.5);

    startEngine("right");
    expect(phaseOf()).toBe("starting");
    stopEngine("left");
    // The other still has the lever
    expect(flight.values.throttle).toBe(1.1);
    stopEngine("right");
    expect(flight.values.throttle).toBe(0);
    turnFor(14);
    expect(phaseOf()).toBe("off");
  });

  it("have nozzles that shut at military power and open for reheat", () => {
    expect(exitMeters(1)).toBeLessThan(exitMeters(0));
    expect(exitMeters(1.1)).toBeGreaterThan(exitMeters(0));
  });
});
