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
import { hasBoard } from "./boardOnScreen";
import { answerMissile } from "./defenceSwitches";
import { readTracks } from "./readTracks";
import { pageOf } from "./paintWideScreen";
import { areScreensLit, useScreenPower } from "./screenPower";
import type { Live } from "./tile";
import { flyingSeat } from "./seat";
import { type PageId, useCockpit } from "./useCockpit";

/** With less motion asked for, everything jumps once in a while instead. */
const CALM_MILLISECONDS = 2000;

/** For a page that stands still: the fuel beside its tabs does not. */
const FLIGHT_STATE: Live = { milliseconds: 1000, part: null, wholeEvery: 1 };

/** What goes on by itself on a page now, or undefined for a still one. */
export const liveOf = (page: PageId): Live | undefined => {
  const { live } = pageOf(page, null);

  if (isOnWheels()) return live?.isOnGround === true ? live : undefined;

  return live ?? FLIGHT_STATE;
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
    // The page is not there to be seen
    if (hasBoard()) return;

    count += 1;
    // What flies has its own world, and warns of it by itself
    if (!flyingSeat()) {
      recording.play(milliseconds / 1000);
      hearWarning();
    }
    wide.refresh(isCalm() || count % live.wholeEvery === 0 ? null : live.part);
  }, milliseconds);

  return () => clearInterval(timer);
};

const MOVING_MILLISECONDS = 100;

/**
 * Has a screen drawn again for as long as something on it moves by itself,
 * whatever it shows: a page of the jet, or the dogfight's menu.
 */
export const keepMoving = (screen: Console): (() => void) => {
  const timer = setInterval(
    () => {
      if (!document.hidden && screen.isMoving) screen.refresh();
    },
    isCalm() ? CALM_MILLISECONDS : MOVING_MILLISECONDS,
  );

  return () => clearInterval(timer);
};

/** As often as the small screen is drawn in the air. */
const ATTITUDE_MILLISECONDS = 100;

/** Has the small screen follow the jet in the air, whatever page it is on. */
const followJet = (small: Console): (() => void) => {
  const timer = setInterval(() => {
    if (!document.hidden) small.refresh();
  }, ATTITUDE_MILLISECONDS);

  return () => clearInterval(timer);
};

/**
 * Has the exercise go on, and its page drawn again at the page's own pace, for
 * as long as the pilot has such a page before them. A picture that moves goes on
 * too, and no other page asks for anything.
 */
export const useLivePage = (
  wide: Console,
  small: Console,
  isSeated: boolean,
): void => {
  const page = useCockpit((state) => state.page);
  const isParked = useWeightOnWheels((state) => state.isOnWheels);

  useEffect(() => (isSeated ? keepMoving(wide) : undefined), [wide, isSeated]);
  useEffect(
    () => (isSeated ? play(wide, page) : undefined),
    [wide, isSeated, page, isParked],
  );
  useEffect(
    () => (isSeated && !isParked ? followJet(small) : undefined),
    [small, isSeated, isParked],
  );
};
