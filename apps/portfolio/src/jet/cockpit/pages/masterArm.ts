import { pointOut } from "../pointOut";
import { isCovered, press } from "../actions";
import { flyingSeat } from "../seat";
import type { Box, Tile } from "../tile";
import { isOn, say } from "../useCockpit";

/**
 * Says where the switch is and turns the head to it: no screen arms the jet.
 * In a fight there is no time for that, and the switch goes over by itself.
 */
const showSwitch = (): void => {
  if (flyingSeat()) {
    press("master-arm");

    return;
  }
  if (isCovered("master-arm")) {
    say("Master arm: lift the red guard, right console");
    pointOut("arm-guard");
  } else {
    say(
      isOn("master-arm")
        ? "Master arm: shut the guard for safe"
        : "Master arm: guard is up, throw the switch",
    );
    pointOut("master-arm");
  }
};

const spokenState = (): string =>
  isOn("master-arm") ? "armed" : "safe, under its guard at the right";

/** The whole of the master arm's state, as large as the page allows. */
export const masterArmTile = (box: Box): Tile => ({
  id: "master-arm-state",
  spoken: `Master arm, ${spokenState()}`,
  box,
  text: "MASTER ARM",
  value: isOn("master-arm") ? "ARM" : "SAFE",
  isOn: true,
  look: isOn("master-arm") ? "alarm" : "plain",
  textSize: 25,
  activate: showSwitch,
});

/** The same in a line, at the foot of every other page. */
export const masterArmLine = (): Tile => ({
  id: "master-arm-line",
  spoken: `Master arm, ${spokenState()}`,
  box: { x: 20, y: 202, width: 124, height: 18 },
  text: isOn("master-arm") ? "MASTER ARM" : "MASTER SAFE",
  value: null,
  isOn: isOn("master-arm"),
  look: isOn("master-arm") ? "alarm" : "plain",
  textSize: 10,
  activate: showSwitch,
});
