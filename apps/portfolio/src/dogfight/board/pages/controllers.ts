import { FIGHT_CONTROLLERS } from "@/deck/controllers";
import type { ReadPage } from "../liveBoard";
import { sectionKeys } from "../sectionKeys";
import { useBoard } from "../useBoard";

/** What does what, for who wears a headset. */
export const readControllers: ReadPage = () => ({
  title: "Controls",
  entries: FIGHT_CONTROLLERS[useBoard.getState().section],
  tabs: sectionKeys(),
  groups: [],
});
