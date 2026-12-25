import { create } from "zustand";

/** Whether the camera is on its way between two views. */
export const useIsFlying = create<{ isFlying: boolean }>()(() => ({
  isFlying: false,
}));

/** Says whether it is, to whom waits for a view to be there. */
export const reportFlight = (isFlying: boolean): void => {
  if (useIsFlying.getState().isFlying !== isFlying) {
    useIsFlying.setState({ isFlying });
  }
};
