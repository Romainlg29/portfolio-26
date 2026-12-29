import { playCue } from "@/sound/cues";
import { isOnWheels } from "../../sensors";
import type { ControlId } from "../controlRow";
import { isOn, say, switchTo } from "../useCockpit";

/** A switch that says which way it is, and lets the air follow. */
const telling = (id: ControlId, whenOn: string, whenOff: string) => (): void =>
  say(isOn(id) ? whenOn : whenOff);

/** A button that stays on until it is pressed again. */
const latch = (id: ControlId, name: string) => (): void => {
  switchTo(id, !isOn(id));
  say(`${name} ${isOn(id) ? "on" : "off"}`);
};

/** On, it still has no air to work with, and says so. */
const throwAntiIce = (): void => {
  if (!isOnWheels()) {
    say(
      isOn("anti-ice")
        ? "Anti-ice automatic"
        : "Anti-ice off: clouds choke the engines with ice",
    );

    return;
  }
  if (isOn("anti-ice")) {
    playCue("caution");
    say("Anti-ice automatic: held, no airflow");
  } else say("Anti-ice off");
};

/** What the cockpit's air is set with. How it follows is `useEnvironment`'s. */
export const environmentActions: readonly (readonly [ControlId, () => void])[] =
  [
    ["oxygen", latch("oxygen", "Oxygen")],
    ["air-conditioning", latch("air-conditioning", "Air conditioning")],
    ["anti-ice", throwAntiIce],
    [
      "pressurization",
      telling("pressurization", "Cabin holds its air", "Cabin air dumped"),
    ],
    ["defog", telling("defog", "Warm air on the canopy", "Canopy defog low")],
    [
      "suit-vent",
      telling(
        "suit-vent",
        "Suit ventilation automatic",
        "Suit ventilation off",
      ),
    ],
    [
      "oxygen-supply",
      telling("oxygen-supply", "Oxygen supply on", "Oxygen supply off"),
    ],
    [
      "oxygen-emergency",
      telling(
        "oxygen-emergency",
        "Emergency oxygen: 100 % under pressure",
        "Oxygen back to its mixture",
      ),
    ],
  ];
