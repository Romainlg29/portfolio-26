import { isTurning } from "../engines";
import type { ChecklistId, PowerAction, PowerStatus } from "./checklist";
import { isGeneratorOnLine, whyNoStart } from "./powerModel";

/** One switch the sequence throws by itself. */
type Step = {
  action: PowerAction;
  /** Since the step before it, the least a hand would take */
  afterSeconds: number;
  /** One that stands as it should is passed over */
  isDone: (status: PowerStatus) => boolean;
  /** What it waits for */
  isReady?: (status: PowerStatus) => boolean;
};

/** A sequence that is going. How far is read from the jet itself. */
export type AutomaticRun = {
  id: ChecklistId;
  /** Since it last threw a switch */
  seconds: number;
};

const HAND_SECONDS = 0.35;
/** The second engine follows the first by this. */
const BETWEEN_ENGINES_SECONDS = 2.6;

const canStart = ({ power, phases, throttle }: PowerStatus): boolean =>
  whyNoStart(power, phases, throttle) === null;

/**
 * What somebody may have switched off, put back on: passed over as a rule, as
 * it is all on when the jet is left.
 */
const PUT_BACK: readonly Step[] = [
  {
    action: "ignition-on",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => power.ignition,
  },
  {
    action: "control-primary",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => power.engineControl,
  },
  {
    action: "boost-on",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => power.fuelBoost,
  },
  {
    action: "left-generator-on",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => power.generatorSwitches.left,
  },
  {
    action: "right-generator-on",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => power.generatorSwitches.right,
  },
];

const START: readonly Step[] = [
  {
    action: "throttle-idle",
    afterSeconds: 0,
    // Once one engine runs the lever is the visitor's
    isDone: ({ throttle, phases }) =>
      throttle === 0 || isTurning(phases.left) || isTurning(phases.right),
  },
  {
    action: "battery-on",
    afterSeconds: 0,
    isDone: ({ power }) => power.battery,
  },
  {
    action: "auxiliary-on",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => power.auxiliaryPower,
  },
  ...PUT_BACK,
  {
    action: "master-on",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => power.engineMaster,
  },
  {
    action: "left-on",
    afterSeconds: HAND_SECONDS,
    isDone: ({ phases }) => isTurning(phases.left),
    isReady: canStart,
  },
  {
    action: "right-on",
    afterSeconds: BETWEEN_ENGINES_SECONDS,
    isDone: ({ phases }) => isTurning(phases.right),
    isReady: canStart,
  },
  {
    action: "external-off",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => !power.externalPower,
    isReady: ({ power }) =>
      isGeneratorOnLine(power, "left") && isGeneratorOnLine(power, "right"),
  },
];

/** Back on the desk's cables first: the visitor is not left in the dark. */
const SHUTDOWN: readonly Step[] = [
  {
    action: "external-on",
    afterSeconds: 0,
    isDone: ({ power }) => power.externalPower,
  },
  {
    action: "engines-off",
    afterSeconds: 0,
    isDone: ({ phases }) => !isTurning(phases.left) && !isTurning(phases.right),
  },
  {
    action: "master-off",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => !power.engineMaster,
  },
  {
    action: "auxiliary-off",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => !power.auxiliaryPower,
  },
  {
    action: "battery-off",
    afterSeconds: HAND_SECONDS,
    isDone: ({ power }) => !power.battery,
  },
];

const SEQUENCES: Readonly<Record<ChecklistId, readonly Step[]>> = {
  start: START,
  shutdown: SHUTDOWN,
};

/**
 * Goes on with a sequence by some time.
 * @returns What it does now, if anything, and the run after it: null once it
 * is through
 */
export const goOn = (
  { id, seconds }: AutomaticRun,
  status: PowerStatus,
  deltaSeconds: number,
): { action: PowerAction | null; run: AutomaticRun | null } => {
  const waited = seconds + deltaSeconds;
  const step = SEQUENCES[id].find(({ isDone }) => !isDone(status));

  if (!step) return { action: null, run: null };

  const isDue = waited >= step.afterSeconds && (step.isReady?.(status) ?? true);

  return isDue
    ? { action: step.action, run: { id, seconds: 0 } }
    : { action: null, run: { id, seconds: waited } };
};
