import { engineReadings, onEngineReadings, useEngines } from "../engines";
import { useFuel } from "../fuel";
import { onPowerShown, usePower } from "../power";
import { flight, useJetSettings } from "../settings";
import { groupNamed } from "./benchControls";
import { showGroup, useBench } from "./useBench";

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
  const { left, right } = engineReadings;
  const dials = groupNamed("engines").dials!().flat();

  return [
    ...dials,
    left.throttle.toFixed(2),
    right.throttle.toFixed(2),
    left.reheatShare.toFixed(1),
    right.reheatShare.toFixed(1),
  ].join(" ");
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

/** For the last tick to be seen. */
const AFTER_START_MILLISECONDS = 1600;

/** Goes from the list to the throttle once the automatic start is through. */
const followStart = (): (() => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = usePower.subscribe(({ automatic }, before) => {
    if (automatic !== before.automatic) clearTimeout(timer);
    if (automatic || before.automatic?.id !== "start") return;
    if (useEngines.getState().phase !== "running") return;

    timer = setTimeout(() => {
      if (useBench.getState().group === "start-up") showGroup("engines");
    }, AFTER_START_MILLISECONDS);
  });

  return () => {
    stop();
    clearTimeout(timer);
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
    useFuel.subscribe(repaint),
    onPowerShown(repaint),
    followStart(),
    flight.subscribe(onChangeOf(shownOfFlight, moving.ask)),
    onEngineReadings(onChangeOf(shownOfEngines, moving.ask)),
    moving.stop,
  ];

  return () => {
    for (const stop of stops) stop();
  };
};
