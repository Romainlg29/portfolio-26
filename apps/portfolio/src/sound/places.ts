import type { Vector3Tuple } from "three";

type Place = Readonly<Vector3Tuple>;

/** Where things sound from, in metres, in the hangar's axes. */
export const INTAKES = {
  left: [-1.05, -0.1, -2.7],
  right: [1.05, -0.1, -2.7],
} as const satisfies Record<string, Place>;

export const NOZZLES = {
  left: [-0.75, 0.05, 7.2],
  right: [0.75, 0.05, 7.2],
} as const satisfies Record<string, Place>;

/** The small turbine that starts the engines, between them. */
export const AUXILIARY_AT: Place = [0, 0.4, 3.9];

/** The lamp over the desk, and the strips over the jet's tail. */
export const LAMPS: readonly Place[] = [
  [-5.1, 2.5, -16.4],
  [2.4, 4.3, 8.5],
];

export const KEYBOARD_AT: Vector3Tuple = [-5.76, -1.65, -17.77];
export const MOUSE_AT: Vector3Tuple = [-6.02, -1.68, -17.47];
export const RED_BUTTON_AT: Vector3Tuple = [-5.43, -1.63, -18.14];

/** The cockpit's screens, and the panel under them. */
export const PANEL_AT: Vector3Tuple = [0, 0.62, -4.3];
const LEFT_AT: Vector3Tuple = [-0.42, 0.42, -3.95];
const RIGHT_AT: Vector3Tuple = [0.42, 0.42, -3.95];

/** Where a control of the cockpit clicks, by the side its node is on. */
export const cockpitPlace = (node: string): Vector3Tuple => {
  if (/_L(?:_|$)|Throttle/.test(node)) return LEFT_AT;
  if (/_R(?:_|$)|Stick/.test(node)) return RIGHT_AT;

  return PANEL_AT;
};
