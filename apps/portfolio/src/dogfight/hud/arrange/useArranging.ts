import { create } from "zustand";
import type { Item } from "@/deck/arrangement";

/** What the keys change: one item, the lock's circle, or all of it. */
export type Subject = Item | "circle" | "all";

type Arranging = {
  /** Whether the display is laid out now: the menu makes room for it */
  isOn: boolean;
  subject: Subject;
};

export const useArranging = create<Arranging>()(() => ({
  isOn: false,
  subject: "all",
}));

export const startArranging = (): void =>
  useArranging.setState({ isOn: true, subject: "all" });

/** Goes back to the menu, if there was anything to go back from. */
export const stopArranging = (): void => {
  if (useArranging.getState().isOn) useArranging.setState({ isOn: false });
};

export const choose = (subject: Subject): void => {
  if (useArranging.getState().subject !== subject) {
    useArranging.setState({ subject });
  }
};
