import { vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

/** Red, green and blue in the scene's light: over one, and under none, count. */
type Rgb = readonly [red: number, green: number, blue: number];

/**
 * All that has the colour of what burns, and nothing that glows by its heat.
 * Soot is what makes a flame orange: this one has little, so the gas's own light
 * is seen, blue where it burns hot and violet round that. AgX greys what is
 * bright, which is why some have hardly any green.
 */
export const FLAME_COLORS = {
  /** The gas where it leaves, then whitened, and where it cools */
  root: [0.29, 0.4, 2],
  middle: [0.65, 0.33, 1.52],
  end: [0.89, 0.01, 0.88],
  /** Its end of a flame that is given less fuel */
  leanEnd: [0.67, 0.07, 0.91],
  /** The diamonds and the thread they sit on, near the nozzle and far */
  hotRoot: [0.95, 0.9, 1.2],
  hotEnd: [1.14, 0.38, 1.26],
  /** The thin gas round it, near and far */
  haloRoot: [0.38, 0.42, 1.17],
  haloEnd: [0.69, 0.07, 0.8],
  /** The fire up the nozzle, behind the flame holder */
  pipe: [0.51, 0.32, 0.7],
  /** What it throws on the hangar, on the jet and on the floor */
  light: [0.97, 0.43, 1],
  /** What the jet's paint makes of that, lit by it and mirroring it */
  onPaint: [0.75, 0.72, 0.94],
  inPaint: [0.75, 0.72, 0.94],
  /** The tunnel's mouth, flame and hot steel as one, and it in the paint */
  mouth: [1, 0.33, 0.83],
  mouthInPaint: [0.73, 0.24, 0.64],
  /** Its light on the tunnel's lip, whose own glow is not of it */
  onLip: [1, 0.36, 0.93],
  /** Its image in the wet floor, and what each unit of light adds to that */
  inFloor: [0.9, 0.13, 0.88],
  inFloorBright: [0.02, 0.04, 0.03],
  /** The steam at the tunnel, and the dust the jet lifts */
  steam: [0.97, 0.51, 1],
  dust: [0.96, 0.63, 1],
} as const satisfies Readonly<Record<string, Rgb>>;

type Part = keyof typeof FLAME_COLORS;

/** The same, for the shaders. */
export const flameColors = Object.fromEntries(
  Object.entries(FLAME_COLORS).map(([part, color]): [string, Node<"vec3">] => [
    part,
    vec3(...color),
  ]),
) as Record<Part, Node<"vec3">>;

/** How bright a light is, whichever its colour: a violet one has less red. */
export const strongestOf = (light: Node<"vec3">): Node<"float"> =>
  light.x.max(light.y).max(light.z);
