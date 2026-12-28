import { create } from "zustand";

/** The ways to see a fight that is on, in the order that a key goes through them. */
export const LIVE_ANGLES = ["chase", "tail", "nose", "flyby", "above"] as const;

export type LiveAngle = (typeof LIVE_ANGLES)[number];

/** How whoever flies none of the jets sees them. It stays for the next fight. */
export const useSpectator = create<{ angle: LiveAngle }>()(() => ({
  angle: "chase",
}));

export const nextAngle = (): void =>
  useSpectator.setState(({ angle }) => ({
    angle: LIVE_ANGLES[(LIVE_ANGLES.indexOf(angle) + 1) % LIVE_ANGLES.length]!,
  }));
