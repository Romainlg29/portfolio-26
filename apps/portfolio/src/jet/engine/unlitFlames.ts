import { AFTERBURNER_QUALITY } from "@aeronautic/afterburner";

const unlit = (name: keyof typeof AFTERBURNER_QUALITY) => ({
  ...AFTERBURNER_QUALITY[name],
  lights: 0,
});

/**
 * aeronautic's qualities of a flame, with no light of three's on the scene: the
 * hangar lights itself by its own flames, and a light more has every lit shader
 * compiled again, which freezes the frame.
 */
export const UNLIT_FLAMES = {
  low: unlit("low"),
  medium: unlit("medium"),
  high: unlit("high"),
} as const;
