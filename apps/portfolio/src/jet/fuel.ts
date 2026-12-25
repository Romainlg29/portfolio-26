import { create } from "zustand";
import { DEFAULT_FUEL, type FuelName } from "@/hangar/flameColors";

/** What each is called, in the order they are tried in. */
export const FUELS: readonly { fuel: FuelName; name: string }[] = [
  { fuel: "pink", name: "Soot-free, pink" },
  { fuel: "blue", name: "Soot-free, blue" },
  { fuel: "standard", name: "Standard, orange" },
];

/** What the engines burn. It is kept for the visit only. */
export const useFuel = create<{ fuel: FuelName }>()(() => ({
  fuel: DEFAULT_FUEL,
}));

const indexNow = (): number =>
  FUELS.findIndex(({ fuel }) => fuel === useFuel.getState().fuel);

export const fuelName = (): string => FUELS[indexNow()]!.name;

export const nextFuelName = (): string =>
  FUELS[(indexNow() + 1) % FUELS.length]!.name;

/** Fills up with the next one, which burns at once. */
export const burnNextFuel = (): void =>
  useFuel.setState({ fuel: FUELS[(indexNow() + 1) % FUELS.length]!.fuel });
