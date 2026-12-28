import { type LightSwitch, useJetSettings } from "../settings";
import type { ControlId } from "./controlRow";
import { isOn, say, switchTo, useCockpit } from "./useCockpit";

/** Where the knob goes when the lights are turned on elsewhere. */
export const USUAL_SHARE = 0.7;

let lastShare = USUAL_SHARE;

const shareOf = (id: ControlId): number => useCockpit.getState().knobs[id] ?? 0;

const turnKnob = (id: ControlId, share: number): void =>
  useCockpit.setState(({ knobs }) => ({ knobs: { ...knobs, [id]: share } }));

const setLight = (light: LightSwitch, isLit: boolean): void => {
  const { lights, toggleLight } = useJetSettings.getState();

  if (lights[light] !== isLit) toggleLight(light);
};

/** The lights all together: on when none is, or else off. */
const toggleAll = (): void => {
  const { lights } = useJetSettings.getState();
  const wereOn = Object.values(lights).some(Boolean);

  for (const light of ["navigation", "anticollision", "landing"] as const) {
    setLight(light, !wereOn);
  }
  say(`Outside lights ${wereOn ? "off" : "on"}`);
};

const throwStrobe = (): void => {
  const isLit = isOn("strobe");

  setLight("anticollision", isLit);
  say(`Anti-collision lights ${isLit ? "on" : "off"}`);
};

/** The knob dims the lights, and shut it puts them out. */
const dimNavigation = (share: number): void => {
  if (share > 0) lastShare = share;
  setLight("navigation", share > 0);
};

export const lightActions: readonly (readonly [ControlId, () => void])[] = [
  ["all-lights", toggleAll],
  ["strobe", throwStrobe],
];

export const lightKnobs: readonly (readonly [
  ControlId,
  (share: number) => void,
])[] = [["navigation-light", dimNavigation]];

/** The screens and the bench turn them on too: as if by hand here. */
const mirrorLights = (): void => {
  const { navigation, anticollision } = useJetSettings.getState().lights;

  if (isOn("strobe") !== anticollision) switchTo("strobe", anticollision);
  if (shareOf("navigation-light") > 0 !== navigation) {
    turnKnob("navigation-light", navigation ? lastShare : 0);
  }
};

useJetSettings.subscribe((state, before) => {
  if (state.lights !== before.lights) mirrorLights();
});
