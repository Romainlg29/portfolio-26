/**
 * What takes turns in a headset: the clouds' picture is drawn in one frame, and
 * the helmet's display in the next. Both hang in the world and not on the head,
 * so a head that turns in between sees neither lag, and no frame pays for both.
 */
const turns = { isForClouds: false };

/** @hot */
export const isTurnOfClouds = (): boolean => turns.isForClouds;

/** Once a frame, before all else. @hot */
export const takeTurns = (): void => {
  turns.isForClouds = !turns.isForClouds;
};
