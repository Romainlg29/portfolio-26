import { type LightSwitch, useJetSettings } from "../../settings";
import { turnTo } from "../actions";
import { controlNamed } from "../controls";
import type { Page, Tile } from "../tile";
import { useCockpit } from "../useCockpit";
import { BODY_TOP, LABEL } from "./lines";

const SWITCHES: readonly { light: LightSwitch; name: string }[] = [
  { light: "navigation", name: "Position" },
  { light: "anticollision", name: "Beacons" },
  { light: "landing", name: "Landing" },
];
const TILE = { width: 222, height: 62, gap: 7 } as const;
const BRIGHTNESS_STEP = 0.1;

const lightTile = (light: LightSwitch, name: string, index: number): Tile => {
  const { lights, toggleLight } = useJetSettings.getState();
  const value = lights[light] ? "ON" : "OFF";

  return {
    id: light,
    spoken: `${name} lights, ${value.toLowerCase()}`,
    box: {
      x: 20 + index * (TILE.width + TILE.gap),
      y: BODY_TOP,
      width: TILE.width,
      height: TILE.height,
    },
    text: name.toUpperCase(),
    value,
    isOn: lights[light],
    textSize: 14,
    activate: () => toggleLight(light),
  };
};

const brightness = (): number => useCockpit.getState().knobs.brightness ?? 0;

const brightnessTile = (step: 1 | -1, x: number): Tile => ({
  id: step === 1 ? "brighter" : "dimmer",
  spoken: step === 1 ? "Screens brighter" : "Screens dimmer",
  box: { x, y: BODY_TOP + 90, width: 80, height: 44 },
  text: step === 1 ? "+" : "−",
  value: null,
  isOn: false,
  textSize: 20,
  activate: () =>
    turnTo(controlNamed("brightness"), brightness() + step * BRIGHTNESS_STEP),
});

/** The jet's own lights, and that of its screens. */
export const lightsPage: Page = {
  tiles: () => [
    ...SWITCHES.map(({ light, name }, index) => lightTile(light, name, index)),
    brightnessTile(-1, 20),
    brightnessTile(1, 620),
  ],
  paint: (painter) => {
    const bar = { x: 114, y: BODY_TOP + 108, width: 492, height: 8 };

    painter.text("SCREENS", 20, BODY_TOP + 78, LABEL);
    painter.fillBox({ ...bar, width: bar.width * brightness() }, "body");
    painter.outline(bar, "dim");
  },
};
