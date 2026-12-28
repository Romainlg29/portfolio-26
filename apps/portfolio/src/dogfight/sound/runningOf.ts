import { type Airframe, ENGINES, wholenessOf } from "../combat/parts";

/** What a torn engine still gives, just before it stops. */
const LEAST_RUNNING = 0.5;

/**
 * How much of the engines' sound is left, from 1 to 0 once both have stopped.
 * @param fuelKilograms What is left. Unknown from an older server
 * @hot
 */
export const runningOf = (
  airframe: Airframe,
  fuelKilograms: number | undefined,
): number => {
  if (fuelKilograms !== undefined && fuelKilograms <= 0) return 0;

  let running = 0;

  for (let index = 0; index < ENGINES.length; index += 1) {
    const wholeness = wholenessOf(airframe, ENGINES[index]!);

    if (wholeness > 0) {
      running += LEAST_RUNNING + (1 - LEAST_RUNNING) * wholeness;
    }
  }

  return running / ENGINES.length;
};
