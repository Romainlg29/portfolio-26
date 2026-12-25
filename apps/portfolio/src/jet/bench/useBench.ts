import { create } from "zustand";

/** What the bench tests, one part of the jet at a time. */
export type GroupId =
  | "engines"
  | "start-up"
  | "surfaces"
  | "systems"
  | "lights";

type BenchState = {
  /** The group on the screen */
  group: GroupId;
  /** The control that the page's hidden twin of has the focus */
  focused: string | null;
};

/** What the test bench shows. What it tests is in the jet's own stores. */
export const useBench = create<BenchState>()(() => ({
  group: "engines",
  focused: null,
}));

export const showGroup = (group: GroupId): void => useBench.setState({ group });

/** Brings a control on the screen and marks it, or marks none. */
export const focusControl = (group: GroupId, id: string): void =>
  useBench.setState({ group, focused: id });

export const leaveControl = (): void => useBench.setState({ focused: null });
