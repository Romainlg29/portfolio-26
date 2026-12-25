/* oxlint-disable typescript/no-deprecated -- a frame loop that has stopped is told of in no other way */
import { getScheduler } from "@react-three/fiber";
import { currentRoute, subscribeToRoute } from "@/router";
import { FrameTimes } from "./FrameTimes";
import type { Properties } from "./record";
import { record } from "./record";

/** Where the visitor is, and how to hear of it when they go elsewhere. */
export type Whereabouts = {
  read: () => string;
  subscribe: (listener: () => void) => () => void;
};

const hangarPlaces: Whereabouts = {
  read: () => currentRoute().station,
  subscribe: subscribeToRoute,
};

/**
 * Times the frames while anything moves, and tells of them by place: as the
 * visitor leaves it, or the page. A picture that is still draws none, which is
 * not a slow frame.
 * @param setup What the pictures are drawn with, told with each
 */
export const watchFrames = (
  setup: Properties,
  places: Whereabouts = hangarPlaces,
): (() => void) => {
  const scheduler = getScheduler();
  const times = new FrameTimes();
  let last = 0;
  let place = places.read();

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

  const onMove = (): void => {
    const next = places.read();

    if (next === place) return;

    tell();
    times.clear();
    place = next;
  };

  const onVisibility = (): void => {
    if (document.visibilityState === "hidden") tell();
    last = 0;
  };

  const stops = [
    scheduler.registerGlobal("after", "frame-times", (timestamp) => {
      if (last > 0 && timestamp > last) times.add(timestamp - last);
      last = timestamp;
    }),
    scheduler.onIdle(() => {
      last = 0;
    }),
    places.subscribe(onMove),
  ];

  document.addEventListener("visibilitychange", onVisibility);

  return () => {
    for (const stop of stops) stop();
    document.removeEventListener("visibilitychange", onVisibility);
  };
};
