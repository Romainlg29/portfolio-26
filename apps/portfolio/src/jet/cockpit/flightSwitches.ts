import { flight, useJetSettings } from "../settings";
import { usePower } from "../power";
import type { ControlId } from "./controlRow";
import { flyingSeat } from "./seat";
import { isOn, say, springOff, switchTo, useCockpit } from "./useCockpit";

/**
 * Has the springs take the stick to its neutral, wherever that is now: the
 * surfaces stand by it, as it is the stick they follow.
 */
const settleStick = (): void => {
  if (!useJetSettings.getState().isCheckingControls) {
    useCockpit.setState({ isLetGo: true });
  }
};

const centerTrim = (): void => {
  useCockpit.setState(({ knobs }) => ({
    knobs: { ...knobs, "trim-roll": 0.5, "trim-yaw": 0.5 },
  }));
  settleStick();
  say("Trim neutral");
};

/** Moves each surface to both its stops, as the jet tests itself. */
export const runControlTest = (): void => {
  // In the air they are what the jet flies by
  if (flyingSeat()) return;
  if (usePower.getState().isPowered) {
    useJetSettings.getState().checkControls(true);
  } else say("Flight controls: no power");
};

const testControls = (): void => {
  if (!isOn("flight-controls")) {
    useJetSettings.getState().checkControls(false);
    say("Flight controls: test stopped");

    return;
  }
  say("Flight controls: testing, watch the wings");
  runControlTest();
  if (!useJetSettings.getState().isCheckingControls) {
    springOff("flight-controls");
  }
};

const refuseAutopilot = (): void => {
  say("Autopilot: not on the ground");
  springOff("autopilot");
};

/** What a press on the trim panel and on the stick's hat does. */
export const flightActions: readonly (readonly [ControlId, () => void])[] = [
  ["trim", centerTrim],
  ["autopilot", refuseAutopilot],
  ["flight-controls", testControls],
];

/** What follows as a trim knob turns. */
export const flightKnobs: readonly (readonly [ControlId, () => void])[] = [
  ["trim-roll", settleStick],
  ["trim-yaw", settleStick],
];

/** The bench runs the same test, and it ends by itself: at the true neutral. */
useJetSettings.subscribe(({ isCheckingControls }, before) => {
  if (isCheckingControls === before.isCheckingControls) return;

  if (isOn("flight-controls") !== isCheckingControls) {
    switchTo("flight-controls", isCheckingControls);
  }

  const { roll, pitch, yaw } = flight.values;
  const isLeftAtZero = roll === 0 && pitch === 0 && yaw === 0;

  if (!isCheckingControls && isLeftAtZero) settleStick();
});
