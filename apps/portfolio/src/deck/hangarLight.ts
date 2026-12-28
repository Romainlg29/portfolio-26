import { Dimmer } from "@/scene/Dimmer";

export const LIGHTS_OUT_SECONDS = 0.8;
const LIGHTS_ON_SECONDS = 1.8;

/** The light of the hangar, which goes out for a fight and comes on after it. */
export const hangarLight = new Dimmer(1);

export const turnLightsOff = (): void =>
  hangarLight.turnTo(0, LIGHTS_OUT_SECONDS);

export const turnLightsOn = (): void =>
  hangarLight.turnTo(1, LIGHTS_ON_SECONDS);

/** Whether this page was come to from the dogfight's own, and not by a reload. */
const isFromFight = (): boolean => {
  const { referrer } = document;

  return (
    referrer !== "" &&
    new URL(referrer).origin === location.origin &&
    new URL(referrer).pathname.startsWith("/dogfight")
  );
};

/** Has the lights come on over whoever is back from a fight in another page. */
export const welcomeBack = (): void => {
  if (!isFromFight()) return;

  hangarLight.cutTo(0);
  turnLightsOn();
};
