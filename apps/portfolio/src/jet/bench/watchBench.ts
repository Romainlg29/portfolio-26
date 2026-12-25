import { engineReadings, onEngineReadings, useEngines } from "../engines";
import { flight, useJetSettings } from "../settings";
import { groupNamed } from "./benchControls";
import { useBench } from "./useBench";

/** As often as the screen follows what moves: a drag, or the control check. */
const FOLLOW_MILLISECONDS = 40;

/**
 * Lets a call through at most so often. The last one asked for is never lost.
 * @returns The call, and how to stop one that waits
 */
export const atMostEvery = (milliseconds: number, call: () => void) => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let isAsked = false;

  const go = (): void => {
    call();
    timer = setTimeout(() => {
      timer = null;
      if (!isAsked) return;

      isAsked = false;
      go();
    }, milliseconds);
  };

  return {
    ask: () => {
      if (timer === null) go();
      else isAsked = true;
    },
    stop: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      isAsked = false;
    },
  };
};

/** What the page shows of the flight, for a write that changes none to pass. */
const shownOfFlight = (): string => {
  const { throttle, pitch, roll, yaw, airbrake } = flight.values;

  return [throttle, pitch, roll, yaw, airbrake]
    .map((value) => value.toFixed(2))
    .join(" ");
};

const shownOfEngines = (): string => {
  const { throttle, reheatShare } = engineReadings;
  const dials = groupNamed("engines").dials!().flat();

  return [...dials, throttle.toFixed(2), reheatShare.toFixed(1)].join(" ");
};

/** Calls back only when what is read has changed. */
const onChangeOf = (read: () => string, call: () => void): (() => void) => {
  let before = read();

  return () => {
    const now = read();

    if (now === before) return;

    before = now;
    call();
  };
};

/**
 * Calls back when something the bench shows has changed, and no more often than
 * it is worth painting.
 * @returns How to stop
 */
export const watchBench = (repaint: () => void): (() => void) => {
  const moving = atMostEvery(FOLLOW_MILLISECONDS, repaint);
  const stops = [
    useBench.subscribe((state, before) => {
      if (state.group !== before.group) repaint();
    }),
    useJetSettings.subscribe(repaint),
    useEngines.subscribe(repaint),
    flight.subscribe(onChangeOf(shownOfFlight, moving.ask)),
    onEngineReadings(onChangeOf(shownOfEngines, moving.ask)),
    moving.stop,
  ];

  return () => {
    for (const stop of stops) stop();
  };
};
