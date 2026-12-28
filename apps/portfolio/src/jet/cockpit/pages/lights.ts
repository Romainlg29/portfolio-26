import type { PictureName } from "@/deck/board";
import { type LightSwitch, useJetSettings } from "../../settings";
import { turnTo } from "../actions";
import { controlNamed } from "../controls";
import type { Page, Tile } from "../tile";
import { useCockpit } from "../useCockpit";
import { cardTile } from "./cardTile";
import { BODY_TOP } from "./lines";

const SWITCHES: readonly {
  light: LightSwitch;
  name: string;
  picture: PictureName;
}[] = [
  { light: "navigation", name: "Position", picture: "positionLights" },
  { light: "anticollision", name: "Anti-collision", picture: "beacons" },
  { light: "landing", name: "Landing", picture: "landingLights" },
];
const GAP = 7;
const CARD = { width: 222, height: 92 } as const;
const SCREENS = {
  y: BODY_TOP + CARD.height + GAP,
  width: 336.5,
  height: 50,
} as const;
const BRIGHTNESS_STEP = 0.1;

const lightTile = (
  { light, name, picture }: (typeof SWITCHES)[number],
  index: number,
): Tile => {
  const { lights, toggleLight } = useJetSettings.getState();
  const note = lights[light] ? "On" : "Off";

  return cardTile({
    id: light,
    spoken: `${name} lights, ${note.toLowerCase()}`,
    box: { x: 20 + index * (CARD.width + GAP), y: BODY_TOP, ...CARD },
    text: name,
    note,
    picture,
    isOn: lights[light],
    activate: () => toggleLight(light),
  });
};

const brightness = (): number => useCockpit.getState().knobs.brightness ?? 0;

const brightnessTile = (step: 1 | -1, index: number): Tile => {
  const { width, ...rest } = SCREENS;
  const name = step === 1 ? "Screens brighter" : "Screens dimmer";

  return cardTile({
    id: step === 1 ? "brighter" : "dimmer",
    spoken: name,
    box: { x: 20 + index * (width + GAP), width, ...rest },
    text: name,
    picture: step === 1 ? "brighter" : "dimmer",
    level: brightness(),
    activate: () =>
      turnTo(controlNamed("brightness"), brightness() + step * BRIGHTNESS_STEP),
  });
};

/** The jet's own lights, and that of its screens. */
export const lightsPage: Page = {
  tiles: () => [
    ...SWITCHES.map((light, index) => lightTile(light, index)),
    brightnessTile(-1, 0),
    brightnessTile(1, 1),
  ],
  // Its cards say all that there is
  paint: () => {},
};
