import type { PageName, Route } from "@/router";
import {
  blendFramings,
  fitFraming,
  type Framing,
  frameScreen,
  type ScreenPlacement,
  turnFraming,
} from "./framing";
import { framingAt, viewOf } from "./stations";
import type { JetSide } from "./jetSide";

/** Narrower than this, one monitor is framed rather than both. */
const BOTH_MONITORS_ASPECT = 1.3;
/** A phone held sideways: two monitors are there, too small to read. */
const SHORT_WINDOW_PIXELS = 500;
/** How much of the window's height the overlay leaves to a monitor. */
const CLEAR_OF_OVERLAY = 0.86;
/**
 * How far the camera turns at the front of the jet, for all of it to stand in
 * the middle, as far from the names on its one side as on the other.
 */
const CENTERED_DEGREES = 5;
/** How far the camera leans from the desk to the monitor it reads. */
const LEAN = 0.3;
/** At the test bench less: the other monitor shows the jet's engines. */
const BENCH_LEAN = 0;

/**
 * What the camera sees for an address: a station, leaning to the monitor of
 * its page, or that monitor alone, for a detail page and on a small window.
 * @param size The window's, in CSS pixels
 */
export const shotOf = (
  route: Route,
  side: JetSide,
  size: { width: number; height: number },
  screenOf: (page: PageName) => ScreenPlacement | null,
): Framing => {
  const aspect = size.width / size.height;
  const { station, page, slug } = route;
  const view = viewOf(route, side);
  const fitted = fitFraming(framingAt(view, aspect), aspect);
  const framing =
    view === "jet" && aspect >= 1
      ? turnFraming(fitted, CENTERED_DEGREES)
      : fitted;
  const screen = station === "console" && page !== null ? screenOf(page) : null;

  if (screen === null) return framing;

  const close = frameScreen(screen, aspect, CLEAR_OF_OVERLAY);

  const isSmall =
    aspect < BOTH_MONITORS_ASPECT || size.height < SHORT_WINDOW_PIXELS;

  return slug !== null || isSmall
    ? close
    : blendFramings(framing, close, page === "aircraft" ? BENCH_LEAN : LEAN);
};
