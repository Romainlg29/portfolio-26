import type { FC } from "react";
import { ControlLabel } from "@/jet/cockpit/ControlLabel";
import { SEAT_CURSOR } from "./SeatMinder";

/** What is looked at and can be pressed: a ring on it, and its name. */
export const SeatCursor: FC = () => (
  <>
    <span id={SEAT_CURSOR} className="seat-cursor" aria-hidden hidden />
    <ControlLabel />
  </>
);
