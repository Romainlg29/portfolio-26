import { isPlayground, useDogfight } from "../../combat/useDogfight";
import type { ReadPage } from "../liveBoard";
import { headsetKeys } from "./fight";

/** Over a fight. Only training waits behind it. */
export const readPause: ReadPage = ({ dogfight, isCompact }) => {
  const state = useDogfight.getState();
  const isTraining = state.mode === "training";

  return {
    lines: [
      isTraining
        ? "The fight waits for you."
        : "The fight goes on without you.",
      ...(isCompact ? [] : ["Escape takes you back to it."]),
    ],
    groups: [
      { columns: 1, keys: headsetKeys() },
      {
        columns: 2,
        keys: [
          {
            id: "go-on",
            name: "Go on",
            isMain: true,
            press: () => dogfight.goOn(),
          },
          {
            id: "leave",
            name: isPlayground(state) ? "Stop flying" : "Give up",
            press: () => dogfight.leaveFight(),
          },
        ],
      },
    ],
  };
};
