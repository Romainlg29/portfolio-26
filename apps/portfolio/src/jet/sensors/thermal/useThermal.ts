import { create } from "zustand";
import type { ThermalView } from "./ThermalView";

/** The infrared's true picture, once it can be taken: null draws one. */
export const useThermal = create<{ view: ThermalView | null }>()(() => ({
  view: null,
}));
