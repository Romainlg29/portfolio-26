import {
  ENGINE_SIDES,
  type EngineReadings,
  engineReadings,
  type EngineSide,
  onEngineReadings,
} from "../../engines";

/** How many readings a trace shows: ten a second, so half a minute. */
export const TRACE_LENGTH = 300;

export type TracedReading = "coreShare" | "exhaustKelvins" | "fuel";

type Trace = Readonly<Record<TracedReading, number[]>>;

const emptyTrace = (): Trace => ({
  coreShare: [],
  exhaustKelvins: [],
  fuel: [],
});

/** What each engine has shown of late, the newest last. */
export const engineTraces: Readonly<Record<EngineSide, Trace>> = {
  left: emptyTrace(),
  right: emptyTrace(),
};

/** How far each fan has turned on the screen, in radians. */
export const fanTurns: Record<EngineSide, number> = { left: 0, right: 0 };

/** At full speed, from one picture to the next: slow enough to be followed. */
const TURN_RADIANS = 0.17;

const keep = (values: number[], value: number): void => {
  values.push(value);
  if (values.length > TRACE_LENGTH) values.shift();
};

const keepReadings = (
  { coreShare, exhaustKelvins, fuel }: Trace,
  readings: Readonly<EngineReadings>,
): void => {
  keep(coreShare, readings.coreShare);
  keep(exhaustKelvins, readings.exhaustKelvins);
  keep(fuel, readings.fuelKilogramsPerSecond);
};

onEngineReadings(() => {
  for (const side of ENGINE_SIDES) {
    keepReadings(engineTraces[side], engineReadings[side]);
    fanTurns[side] += engineReadings[side].fanShare * TURN_RADIANS;
  }
});
