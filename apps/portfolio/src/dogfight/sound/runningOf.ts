import { type Airframe, ENGINES, wholenessOf } from "../combat/parts";

/** What a torn engine still gives, just before it stops. */
const LEAST_RUNNING = 0.5;
const BOTH_TURN = [1, 1] as const;

/**
 * How much of the engines' sound is left, from 1 to 0 once both have stopped.
 * @param fuelKilograms What is left. Unknown from an older server
 * @param turning How fast each turns, from 0 to 1, by its switch
 * @hot
 */
export const runningOf = (
  airframe: Airframe,
  fuelKilograms: number | undefined,
  turning: readonly [left: number, right: number] = BOTH_TURN,
): number => {
  if (fuelKilograms !== undefined && fuelKilograms <= 0) return 0;

  let running = 0;

  for (let index = 0; index < ENGINES.length; index += 1) {
    const wholeness = wholenessOf(airframe, ENGINES[index]!);

    if (wholeness > 0) {
      running +=
        turning[index]! * (LEAST_RUNNING + (1 - LEAST_RUNNING) * wholeness);
    }
  }

  return running / ENGINES.length;
};
