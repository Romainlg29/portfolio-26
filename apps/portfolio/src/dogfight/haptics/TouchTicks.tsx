import type { FC } from "react";
import { useControls } from "../input/useControls";
import { holdTicks } from "./holdTicks";
import { tapTicks } from "./tapTicks";
import { canTick, isVibrationOn, takeTick } from "./vibration";

const useTicks = (): boolean =>
  useControls((controls) => isVibrationOn(controls.isVibrationOn)) && canTick();

const attachHold = (host: HTMLElement | null) =>
  host ? holdTicks(host, takeTick) : undefined;

const attachTap = (mark: HTMLElement | null) =>
  mark?.parentElement ? tapTicks(mark.parentElement, takeTick) : undefined;

/**
 * Lies unseen over what a thumb holds and moves, on an iPhone alone: whatever
 * is to be felt is then felt by that thumb.
 */
export const HoldTicks: FC = () =>
  useTicks() ? <span ref={attachHold} className="touch-ticks" /> : null;

/** Has a tap on anything beside this in its parent be felt, on an iPhone. */
export const TapTicks: FC = () =>
  useTicks() ? <span ref={attachTap} hidden /> : null;
