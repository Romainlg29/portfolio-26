import type { PictureName } from "@/deck/board";
import { type LightSwitch, useJetSettings } from "../../settings";
import { turnTo } from "../actions";
import { controlNamed } from "../controls";
import type { Box, Page, Tile } from "../tile";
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
  box: Box,
): Tile => {
  const { lights, toggleLight } = useJetSettings.getState();
  const note = lights[light] ? "On" : "Off";

  return cardTile({
    id: light,
    spoken: `${name} lights, ${note.toLowerCase()}`,
    box,
    text: name,
    note,
    picture,
    isOn: lights[light],
    activate: () => toggleLight(light),
  });
};

const brightness = (): number => useCockpit.getState().knobs.brightness ?? 0;

const brightnessTile = (step: 1 | -1, box: Box): Tile => {
  const name = step === 1 ? "Screens brighter" : "Screens dimmer";

  return cardTile({
    id: step === 1 ? "brighter" : "dimmer",
    spoken: name,
    box,
    text: name,
    picture: step === 1 ? "brighter" : "dimmer",
    level: brightness(),
    activate: () =>
      turnTo(controlNamed("brightness"), brightness() + step * BRIGHTNESS_STEP),
  });
};

/** Three over two, as the whole screen has them. */
const pageBox = (index: number): Box => {
  if (index < SWITCHES.length) {
    return { x: 20 + index * (CARD.width + GAP), y: BODY_TOP, ...CARD };
  }

  const column = index - SWITCHES.length;

  return { x: 20 + column * (SCREENS.width + GAP), ...SCREENS };
};

/** A key for each light, then the two for the screens. */
export const lightTiles = (boxOf: (index: number) => Box): readonly Tile[] => [
  ...SWITCHES.map((light, index) => lightTile(light, boxOf(index))),
  brightnessTile(-1, boxOf(SWITCHES.length)),
  brightnessTile(1, boxOf(SWITCHES.length + 1)),
];

/** The jet's own lights, and that of its screens. */
export const lightsPage: Page = {
  tiles: () => lightTiles(pageBox),
  // Its cards say all that there is
  paint: () => {},
};
