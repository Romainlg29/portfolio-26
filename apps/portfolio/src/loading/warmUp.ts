import { useEffect, useState } from "react";
import { firstPicture } from "./progress";

type Task = () => Promise<void> | void;

/** For a browser that has no idle time to tell of: a frame, about. */
const PAUSE_MILLISECONDS = 16;
/** A page that is never idle still gets on with it. */
const LONGEST_WAIT_MILLISECONDS = 500;

/** Waits for the page to have nothing else to do. */
export const whenIdle = (): Promise<void> =>
  new Promise((resolve) => {
    if (typeof requestIdleCallback === "undefined") {
      setTimeout(resolve, PAUSE_MILLISECONDS);
    } else {
      requestIdleCallback(() => resolve(), {
        timeout: LONGEST_WAIT_MILLISECONDS,
      });
    }
  });

let last: Promise<void> = firstPicture;

/**
 * Does some work after the first picture, when the page has nothing else to
 * do, and after all that was asked for before it: one thing at a time, for
 * none to make a frame long.
 * @returns When it is done
 */
export const warmUp = (task: Task): Promise<void> => {
  const work = last.then(whenIdle).then(task);

  // One that fails leaves the others their turn, and says so to its own caller
  last = work.catch(() => {});

  return work;
};

/**
 * Whether it is this component's turn to get ready for what may come: false
 * until the first picture is there, and what asked before it is done.
 */
export const useIsWarm = (): boolean => {
  const [isWarm, setIsWarm] = useState(false);

  useEffect(() => {
    let isWanted = true;

    void warmUp(() => {
      if (isWanted) setIsWarm(true);
    });

    return () => {
      isWanted = false;
    };
  }, []);

  return isWarm;
};
