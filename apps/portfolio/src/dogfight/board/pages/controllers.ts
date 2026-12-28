import type { BoardEntry } from "@/deck/board";
import { partOf, type ReadPage } from "../liveBoard";

/** Where a headset's controllers have everything. */
const CONTROLLERS: readonly BoardEntry[] = [
  { name: "Pitch and roll", value: "Right stick" },
  { name: "Throttle, rudder", value: "Left stick" },
  { name: "Gun", value: "Right trigger" },
  { name: "Missile", value: "A" },
  { name: "Lock, or drop it", value: "Left trigger" },
  { name: "Watch the missile", value: "A, held" },
  { name: "Put its picture away", value: "Touch it, trigger" },
  { name: "Other missile", value: "B" },
  { name: "See through the jet", value: "B, held" },
  { name: "Flares", value: "X" },
  { name: "Chaff", value: "X, held" },
  { name: "This menu", value: "Y" },
  { name: "Radar", value: "Y, held" },
  { name: "Centre the view", value: "Right stick pressed" },
  { name: "Night view", value: "The same, held" },
  { name: "Angle limiter", value: "Left stick pressed" },
  { name: "Helmet marks", value: "The same, held" },
  { name: "Hold stick, throttle", value: "Grips squeezed" },
  { name: "Air brake", value: "Lever back at idle" },
  { name: "Switch or screen", value: "Touch, trigger" },
  { name: "Red guard, handle", value: "Left trigger, held" },
];
const SHOWN = 12;

/** What does what, for who wears a headset. */
export const readControllers: ReadPage = () => {
  const { shown, pager } = partOf(CONTROLLERS, SHOWN);

  return {
    title: "Controls",
    entries: shown,
    groups: [{ columns: 4, keys: pager }],
  };
};
