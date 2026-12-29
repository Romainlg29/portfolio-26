import { useEngines } from "../../engines";
import { isOnWheels } from "../../sensors";
import { isOn } from "../useCockpit";
import { useEnvironment } from "./useEnvironment";

type Line = readonly [string, string];

/**
 * The intakes' and the wings' heat: it waits for air to flow over them, which
 * a parked jet has none of, so on automatic it says why it is held.
 */
const readAntiIce = (): string => {
  if (!isOn("anti-ice")) return "Off";

  return isOnWheels() ? "No airflow" : "Auto";
};

/** The cockpit's air, one dial a line, in steps an eye can follow. */
export const environmentLines = (): readonly Line[] => {
  const {
    cabinCelsius,
    cabinKilopascals,
    glassCelsius,
    suitCelsius,
    oxygenLitersPerMinute,
    oxygenPercent,
  } = useEnvironment.getState();
  const flow = Math.round(oxygenLitersPerMinute);

  return [
    ["Air con", isOn("air-conditioning") ? "On" : "Off"],
    ["Cabin", `${Math.round(cabinCelsius)} °C`],
    ["Pressure", `${cabinKilopascals.toFixed(1)} kPa`],
    ["Suit", `${Math.round(suitCelsius)} °C`],
    ["Glass", `${Math.round(glassCelsius)} °C`],
    ["O2 flow", flow === 0 ? "Off" : `${flow} l/min`],
    ["O2 share", `${Math.round(oxygenPercent)} %`],
    ["Anti-ice", readAntiIce()],
  ];
};

/** Calls back when a line of it reads otherwise. */
export const onEnvironmentShown = (listener: () => void): (() => void) => {
  let shown = String(environmentLines());

  return useEnvironment.subscribe(() => {
    const now = String(environmentLines());

    if (now !== shown) listener();
    shown = now;
  });
};

/** What is wrong with the cockpit's air, for the cautions. */
export const environmentCautions = (): readonly string[] => {
  const { phase } = useEngines.getState();
  const cautions = [
    isOn("oxygen") && !isOn("oxygen-supply") && "OXYGEN SUPPLY OFF",
    !isOn("pressurization") && "CABIN DUMP",
    phase === "running" && !isOn("anti-ice") && "ANTI-ICE OFF",
  ];

  return cautions.filter((caution) => caution !== false);
};
