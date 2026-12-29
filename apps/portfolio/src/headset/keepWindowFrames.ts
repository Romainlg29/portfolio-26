/** As often as the headset draws. */
const STEP_MILLISECONDS = 1000 / 72;

/**
 * Has what waits for the window's next frame go on by a clock. A headset stops
 * the window's frames for as long as it shows something else, and three asks
 * by them whether a shader is made, as the land does for its tiles: the first
 * wait never ended, and the headset stayed black.
 * @returns What gives the window its own frames back
 */
export const keepWindowFrames = (): (() => void) => {
  const { requestAnimationFrame, cancelAnimationFrame } = window;
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  let last = 0;

  window.requestAnimationFrame = (callback) => {
    // Below zero, where the window has none of its own
    last -= 1;

    const handle = last;
    const run = (): void => {
      timers.delete(handle);
      callback(performance.now());
    };

    timers.set(handle, setTimeout(run, STEP_MILLISECONDS));

    return handle;
  };
  window.cancelAnimationFrame = (handle) => {
    if (handle >= 0) {
      cancelAnimationFrame.call(window, handle);

      return;
    }

    clearTimeout(timers.get(handle));
    timers.delete(handle);
  };

  // What still waits comes by its timer
  return () => {
    window.requestAnimationFrame = requestAnimationFrame;
    window.cancelAnimationFrame = cancelAnimationFrame;
  };
};
