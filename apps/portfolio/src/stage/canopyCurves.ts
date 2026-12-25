import { during, ease, easeSoftly } from "./curves";

/** How far it opens: a little less than its hinge allows, to settle back. */
export const OPEN_DEGREES = 44;
/** What the latches give when they let go: the seal, no more. */
const UNLATCHED_DEGREES = 0.7;
/** Past its place, before the jacks hold it. */
const SETTLE_DEGREES = 0.8;

const LATCHES_OPEN_SECONDS = 0.45;
const RISEN_SECONDS = 4.6;
export const OPENING_SECONDS = 5.3;

/** Where the seal starts to take it, on the way down. */
const SEAL_DEGREES = 2.2;
const LOWERED_SECONDS = 3.9;
const SEALED_SECONDS = 4.9;
export const CLOSING_SECONDS = 5.2;

/**
 * How far the canopy is open since its latches were let go: a jolt, a rise on
 * its jacks, and a slight settle.
 * @hot
 */
export const openingDegrees = (seconds: number): number => {
  const jolt = ease(during(seconds, 0.12, LATCHES_OPEN_SECONDS));
  const rise = easeSoftly(during(seconds, LATCHES_OPEN_SECONDS, RISEN_SECONDS));
  const settle = ease(during(seconds, RISEN_SECONDS, OPENING_SECONDS));

  return (
    UNLATCHED_DEGREES * jolt +
    (OPEN_DEGREES + SETTLE_DEGREES - UNLATCHED_DEGREES) * rise -
    SETTLE_DEGREES * settle
  );
};

/**
 * How far it is open since it was told to shut: down to its seal, slowly
 * through the last centimetres, then the latches pull it home.
 * @hot
 */
export const closingDegrees = (seconds: number): number => {
  const fall = ease(during(seconds, 0, LOWERED_SECONDS));
  const seal = easeSoftly(
    during(seconds, LOWERED_SECONDS - 0.7, SEALED_SECONDS),
  );
  const pull = ease(during(seconds, SEALED_SECONDS, CLOSING_SECONDS));

  return (
    OPEN_DEGREES -
    (OPEN_DEGREES - SEAL_DEGREES) * fall -
    (SEAL_DEGREES - UNLATCHED_DEGREES) * seal -
    UNLATCHED_DEGREES * pull
  );
};

/** Finer than an eye sees it jump. */
const HALVINGS = 14;

/**
 * When a canopy is as far open as this, on its way: for one that is told to
 * turn back before it is there.
 */
export const secondsAt = (degrees: number, isOpening: boolean): number => {
  const read = isOpening ? openingDegrees : closingDegrees;
  let from = 0;
  // The settle comes back over the same angles: only the rise is searched
  let to = isOpening ? RISEN_SECONDS : CLOSING_SECONDS;

  for (let i = 0; i < HALVINGS; i += 1) {
    const middle = (from + to) / 2;
    const isBefore = isOpening
      ? read(middle) < degrees
      : read(middle) > degrees;

    if (isBefore) from = middle;
    else to = middle;
  }

  return (from + to) / 2;
};
