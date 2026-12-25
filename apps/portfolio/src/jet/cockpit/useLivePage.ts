import { useEffect } from "react";
import type { Console } from "@/consoles";
import { isCalm } from "@/scene/isCalm";
import { playCue } from "@/sound/cues";
import {
  isOnWheels,
  missileWarning,
  recording,
  useWeightOnWheels,
} from "../sensors";
import { answerMissile } from "./defenceSwitches";
import { readTracks } from "./readTracks";
import { pageOf } from "./paintWideScreen";
import { areScreensLit, useScreenPower } from "./screenPower";
import type { Live } from "./tile";
import { type PageId, useCockpit } from "./useCockpit";

/** With less motion asked for, everything jumps once in a while instead. */
const CALM_MILLISECONDS = 2000;

/** What goes on by itself on a page now, or undefined for a still one. */
export const liveOf = (page: PageId): Live | undefined => {
  const { live } = pageOf(page, null);

  return live && isOnWheels() && live.isOnGround !== true ? undefined : live;
};

let wasWarned = false;

/** Sounds the caution once for each missile of the exercise, and answers it. */
const hearWarning = (): void => {
  const isWarned = missileWarning(readTracks()) !== null;

  if (isWarned && !wasWarned) {
    playCue("caution");
    answerMissile();
  }
  wasWarned = isWarned;
};

/** Goes on with one page until it is told to stop. */
const play = (wide: Console, page: PageId): (() => void) | undefined => {
  const live = liveOf(page);

  if (!live) return undefined;

  const milliseconds = isCalm() ? CALM_MILLISECONDS : live.milliseconds;
  let count = 0;
  const timer = setInterval(() => {
    if (document.hidden || !areScreensLit(useScreenPower.getState())) return;

    count += 1;
    recording.play(milliseconds / 1000);
    hearWarning();
    wide.refresh(isCalm() || count % live.wholeEvery === 0 ? null : live.part);
  }, milliseconds);

  return () => clearInterval(timer);
};

/**
 * Has the exercise go on, and its page drawn again at the page's own pace, for
 * as long as the pilot has such a page before them. No other page asks for anything.
 */
export const useLivePage = (wide: Console, isSeated: boolean): void => {
  const page = useCockpit((state) => state.page);
  const isParked = useWeightOnWheels((state) => state.isOnWheels);

  useEffect(
    () => (isSeated ? play(wide, page) : undefined),
    [wide, isSeated, page, isParked],
  );
};
