import { type EnginePhases, type EngineSide, isTurning } from "../engines";

/** Which of the pilot's power switches are on, and what has run up since. */
export type PowerState = {
  battery: boolean;
  /** The cables from the desk: current, and air to start with */
  externalPower: boolean;
  /** The small turbine's switch. It runs once `auxiliaryShare` is 1. */
  auxiliaryPower: boolean;
  /** How far it has run up, 0 to 1 */
  auxiliaryShare: number;
  /** Lets fuel to both engines */
  engineMaster: boolean;
  /** What each engine's generator has come up to, 0 to 1 */
  generatorShares: Readonly<Record<EngineSide, number>>;
};

export const PARKED: PowerState = {
  battery: false,
  externalPower: true,
  auxiliaryPower: false,
  auxiliaryShare: 0,
  engineMaster: false,
  generatorShares: { left: 0, right: 0 },
};

/** A real one takes half a minute. */
const AUXILIARY_SECONDS = 3.2;
const AUXILIARY_RUN_DOWN_SECONDS = 2.4;
/** From idle until a generator is let on the line. */
const GENERATOR_SECONDS = 1.2;

export const isAuxiliaryRunning = ({ auxiliaryShare }: PowerState): boolean =>
  auxiliaryShare === 1;

export const isGeneratorOnLine = (
  { generatorShares }: PowerState,
  side: EngineSide,
): boolean => generatorShares[side] === 1;

/** Whether what a battery cannot carry has current: radar, sensors, cooling. */
export const hasMainPower = (state: PowerState): boolean =>
  state.externalPower ||
  isAuxiliaryRunning(state) ||
  isGeneratorOnLine(state, "left") ||
  isGeneratorOnLine(state, "right");

/** Whether there is any current: for the screens, the cautions, a starter. */
export const hasPower = (state: PowerState): boolean =>
  state.battery || hasMainPower(state);

/** Whether a starter has air: from outside, the small turbine or an engine. */
export const hasStartAir = (state: PowerState, phases: EnginePhases): boolean =>
  state.externalPower ||
  isAuxiliaryRunning(state) ||
  phases.left === "running" ||
  phases.right === "running";

const SIDE_NUMBERS: Readonly<Record<EngineSide, 1 | 2>> = { left: 1, right: 2 };

export const engineNumber = (side: EngineSide): 1 | 2 => SIDE_NUMBERS[side];

/**
 * Why an engine does not start, in the jet's words, or null when it does.
 * @param throttle Where the lever is
 */
export const whyNoStart = (
  state: PowerState,
  phases: EnginePhases,
  throttle: number,
): string | null => {
  if (!hasPower(state)) return "no power: battery off";
  if (!state.engineMaster) return "engine master is off";
  if (throttle > 0 && !isTurning(phases.left) && !isTurning(phases.right)) {
    return "throttle not at idle";
  }
  if (!hasStartAir(state, phases)) return "no start air: start the APU";

  return null;
};

const toward = (value: number, goal: 0 | 1, step: number): number =>
  goal === 1 ? Math.min(1, value + step) : Math.max(0, value - step);

/**
 * What the power has come to after some time: the same object when nothing has
 * changed.
 */
export const stepPower = (
  state: PowerState,
  phases: EnginePhases,
  seconds: number,
): PowerState => {
  // Until it runs it needs a battery, or the cables, to turn it
  const isRunningUp = state.auxiliaryPower && hasPower(state);
  const auxiliaryShare = toward(
    state.auxiliaryShare,
    isRunningUp ? 1 : 0,
    seconds / (isRunningUp ? AUXILIARY_SECONDS : AUXILIARY_RUN_DOWN_SECONDS),
  );
  const shareOf = (side: EngineSide): number =>
    phases[side] === "running"
      ? toward(state.generatorShares[side], 1, seconds / GENERATOR_SECONDS)
      : 0;
  const left = shareOf("left");
  const right = shareOf("right");
  const isSame =
    auxiliaryShare === state.auxiliaryShare &&
    left === state.generatorShares.left &&
    right === state.generatorShares.right;

  return isSame
    ? state
    : { ...state, auxiliaryShare, generatorShares: { left, right } };
};

/** What the jet warns of, worst first, in few words. */
export const cautionsOf = (
  state: PowerState,
  phases: EnginePhases,
): readonly string[] => {
  if (!hasPower(state)) return [];

  const isAnyRunning = phases.left === "running" || phases.right === "running";
  const cautions = [
    !hasMainPower(state) && "ON BATTERY",
    state.externalPower && isAnyRunning && "EXT POWER CONNECTED",
    ...(["left", "right"] as const).map(
      (side) =>
        state.engineMaster &&
        !isGeneratorOnLine(state, side) &&
        `GEN ${engineNumber(side)} OFF`,
    ),
  ];

  return cautions.filter((caution) => caution !== false);
};
