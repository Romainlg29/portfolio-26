import { eject } from "@/stage/eject";
import { flyingSeat } from "./seat";
import { pressTo, say } from "./useCockpit";

/** Held this long, or pulled this far up the window, it is meant. */
const HOLD_MILLISECONDS = 600;
const PULL_PIXELS = 70;
/** How long a first press waits for the second. */
const ARMED_MILLISECONDS = 5000;

let holdTimer: ReturnType<typeof setTimeout> | undefined;
let armedUntil = 0;

const goOut = (): void => {
  clearTimeout(holdTimer);
  holdTimer = undefined;
  armedUntil = 0;
  say("Ejecting");

  const seat = flyingSeat();

  // In a fight it is given up: the next one begins in a jet that is whole
  if (seat) seat.act("giveUp");
  else eject();
};

/** Fires at once: a hand has pulled the handle all the way. */
export const pullOut = goOut;

/** Takes the handle in hand: kept there, it fires. */
export const takeHandle = (): void => {
  pressTo("eject", true);
  clearTimeout(holdTimer);
  holdTimer = setTimeout(goOut, HOLD_MILLISECONDS);
};

/** Pulls it up the window. */
export const pullHandle = (pixels: number): void => {
  if (holdTimer !== undefined && pixels > PULL_PIXELS) goOut();
};

/** Lets go of it, in time or not. */
export const dropHandle = (): void => {
  pressTo("eject", false);
  if (holdTimer === undefined) return;

  clearTimeout(holdTimer);
  holdTimer = undefined;
  say("Eject: pull it up, or hold it");
};

/** What a press of its key does: only the second in a row is meant. */
export const pressHandle = (): void => {
  const now = Date.now();

  if (now < armedUntil) {
    goOut();

    return;
  }

  armedUntil = now + ARMED_MILLISECONDS;
  say("Press again to eject");
};
