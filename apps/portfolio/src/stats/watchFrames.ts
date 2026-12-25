import { addAfterEffect, addTail } from "@react-three/fiber";
import { currentRoute, subscribeToRoute } from "@/router";
import { FrameTimes } from "./FrameTimes";
import type { Properties } from "./record";
import { record } from "./record";

/**
 * Times the frames while anything moves, and tells of them by place: as the
 * visitor leaves it, or the page. A picture that is still draws none, which is
 * not a slow frame.
 * @param setup What the pictures are drawn with, told with each
 */
export const watchFrames = (setup: Properties): (() => void) => {
  const times = new FrameTimes();
  let last = 0;
  let place = currentRoute().station;

  const tell = (): void => {
    const summary = times.read();

    // Too few to tell of yet: they go with the next ones
    if (!summary) return;

    times.clear();
    record("performance", {
      place,
      fps: summary.fps,
      fps_low: summary.fpsLow,
      worst_milliseconds: summary.worstMilliseconds,
      long_frames_percent: summary.longPercent,
      frames: summary.frames,
      moving_seconds: summary.seconds,
      ...setup,
    });
  };

  const onRoute = (): void => {
    const { station } = currentRoute();

    if (station === place) return;

    tell();
    times.clear();
    place = station;
  };

  const onVisibility = (): void => {
    if (document.visibilityState === "hidden") tell();
    last = 0;
  };

  const stops = [
    addAfterEffect((timestamp) => {
      if (last > 0 && timestamp > last) times.add(timestamp - last);
      last = timestamp;
    }),
    addTail(() => {
      last = 0;
    }),
    subscribeToRoute(onRoute),
  ];

  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    for (const stop of stops) stop();
    document.removeEventListener("visibilitychange", onVisibility);
  };
};
