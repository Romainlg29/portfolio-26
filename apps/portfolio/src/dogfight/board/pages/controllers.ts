import type { BoardEntry } from "@/deck/board";
import type { Section } from "../commandRows";
import type { ReadPage } from "../liveBoard";
import { sectionKeys } from "../sectionKeys";
import { useBoard } from "../useBoard";

/** Where a headset's controllers have everything. */
const CONTROLLERS: Readonly<Record<Section, readonly BoardEntry[]>> = {
  flying: [
    { name: "Pitch and roll", value: "Right stick" },
    { name: "Throttle, rudder", value: "Left stick" },
    { name: "Hold stick, throttle", value: "Grips squeezed" },
    { name: "Air brake", value: "Lever back at idle" },
    { name: "Angle limiter", value: "Left stick pressed" },
  ],
  fighting: [
    { name: "Gun", value: "Right trigger" },
    { name: "Missile", value: "A" },
    { name: "Lock, or drop it", value: "Left trigger" },
    { name: "Watch the missile", value: "A, held" },
    { name: "Put its picture away", value: "Touch it, trigger" },
    { name: "Other missile", value: "B" },
    { name: "Flares", value: "X" },
    { name: "Chaff", value: "X, held" },
    { name: "Radar", value: "Y, held" },
  ],
  view: [
    { name: "Centre the view", value: "Right stick pressed" },
    { name: "Night, then thermal", value: "The same, held" },
    { name: "See through the jet", value: "B, held" },
    { name: "Helmet marks", value: "Left stick, held" },
  ],
  utility: [
    { name: "This menu", value: "Y" },
    { name: "Switch or screen", value: "Touch, trigger" },
    { name: "Red guard, handle", value: "Left trigger, held" },
  ],
};

/** What does what, for who wears a headset. */
export const readControllers: ReadPage = () => ({
  title: "Controls",
  entries: CONTROLLERS[useBoard.getState().section],
  tabs: sectionKeys(),
  groups: [],
});
