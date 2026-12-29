import { create } from "zustand";
import { hasStartAir, usePower } from "../../power";
import { useEngines } from "../../engines";
import { useJetSettings } from "../../settings";
import { flyingSeat, readFlown } from "../seat";
import { useCockpit } from "../useCockpit";
import {
  type Environment,
  type EnvironmentDemand,
  settledEnvironment,
  stepEnvironment,
} from "./environmentModel";

/** Dials that settle in half a minute need no more. */
const STEP_MILLISECONDS = 1000;

/** What the switches, the knobs and the jet ask of the cockpit's air now. */
const readDemand = (): EnvironmentDemand => {
  const { switchedOn, knobs } = useCockpit.getState();
  const power = usePower.getState();
  const hasAir = hasStartAir(power, useEngines.getState().phases);

  return {
    isCooling:
      switchedOn.has("air-conditioning") && power.isMainPowered && hasAir,
    isCanopyOpen: useJetSettings.getState().isCanopyOpen,
    isPressurized: switchedOn.has("pressurization"),
    isDefogging: switchedOn.has("defog"),
    isSuitVented: switchedOn.has("suit-vent"),
    isOxygenSupplied:
      power.isMainPowered &&
      switchedOn.has("oxygen") &&
      switchedOn.has("oxygen-supply"),
    isOxygenEmergency: switchedOn.has("oxygen-emergency"),
    altitudeMeters: Math.max(readFlown().altitudeMeters, 0),
    temperatureShare: knobs["cabin-temperature"] ?? 0.5,
    flowShare: knobs["oxygen-flow"] ?? 0.5,
    mixtureShare: knobs["oxygen-mixture"] ?? 0.5,
  };
};

/** The air in the cockpit, as its dials show it. */
export const useEnvironment = create<Environment>()(() =>
  settledEnvironment(readDemand()),
);

let timer: ReturnType<typeof setTimeout> | undefined;

/** All as it comes to, at once: for a jet that is in the air already. */
export const settleEnvironment = (): void =>
  useEnvironment.setState(settledEnvironment(readDemand()));

/** Goes on by some seconds, as the height does too. A jet that flies asks for it. */
export const flyEnvironment = (seconds: number): void => {
  const now = useEnvironment.getState();
  const next = stepEnvironment(now, settledEnvironment(readDemand()), seconds);

  if (next !== now) useEnvironment.setState(next);
};

/** Goes on a second at a time, and only until everything has settled. */
const goOn = (): void => {
  const now = useEnvironment.getState();
  const next = stepEnvironment(
    now,
    settledEnvironment(readDemand()),
    STEP_MILLISECONDS / 1000,
  );

  timer = undefined;
  if (next === now) return;

  useEnvironment.setState(next);
  timer = setTimeout(goOn, STEP_MILLISECONDS);
};

const follow = (): void => {
  if (flyingSeat()) return;

  timer ??= setTimeout(goOn, STEP_MILLISECONDS);
};

useCockpit.subscribe((state, before) => {
  if (state.switchedOn !== before.switchedOn || state.knobs !== before.knobs) {
    follow();
  }
});
useJetSettings.subscribe((state, before) => {
  if (state.isCanopyOpen !== before.isCanopyOpen) follow();
});
usePower.subscribe((state, before) => {
  if (state.isMainPowered !== before.isMainPowered) follow();
});
useEngines.subscribe(follow);
