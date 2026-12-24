import { MathUtils } from "three";
import { create } from "zustand";

/** Where the pilot's head is turned, from the seat's own view. */
export type Look = {
  /** To the left */
  yawRadians: number;
  /** Upwards */
  pitchRadians: number;
  /** How many times larger things are, leaning in: 1 at rest */
  zoom: number;
};

const LONGEST_YAW = MathUtils.degToRad(72);
const LOWEST_PITCH = MathUtils.degToRad(-52);
const HIGHEST_PITCH = MathUtils.degToRad(30);
const MOST_ZOOM = 2.6;

const AHEAD: Look = { yawRadians: 0, pitchRadians: 0, zoom: 1 };

type LookState = Look & {
  turnTo: (look: Partial<Look>) => void;
  turnBy: (yawRadians: number, pitchRadians: number) => void;
  lookAhead: () => void;
};

/** Keeps a look within what a neck, and the model, can take. */
export const withinLimits = ({
  yawRadians,
  pitchRadians,
  zoom,
}: Look): Look => ({
  yawRadians: MathUtils.clamp(yawRadians, -LONGEST_YAW, LONGEST_YAW),
  pitchRadians: MathUtils.clamp(pitchRadians, LOWEST_PITCH, HIGHEST_PITCH),
  zoom: MathUtils.clamp(zoom, 1, MOST_ZOOM),
});

/** How the pilot looks round the cockpit. Elsewhere it is always ahead. */
export const useLook = create<LookState>()((set) => ({
  ...AHEAD,
  turnTo: (look) => set((current) => withinLimits({ ...current, ...look })),
  turnBy: (yawRadians, pitchRadians) =>
    set((current) =>
      withinLimits({
        yawRadians: current.yawRadians + yawRadians,
        pitchRadians: current.pitchRadians + pitchRadians,
        zoom: current.zoom,
      }),
    ),
  lookAhead: () => set(AHEAD),
}));
