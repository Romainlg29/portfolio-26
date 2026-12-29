import type {
  Intersection,
  Object3D,
  PerspectiveCamera,
  Raycaster,
} from "three";

/** Something a hand can press that is only there in a headset. */
export type Item = {
  /** Said beside the hand, or null where the thing says it itself */
  name: string | null;
  press: () => void;
  /** What is dragged is taken as the trigger goes down, and let go of with it */
  take?: (raycaster: Raycaster) => void;
  letGo?: () => void;
};

/** What a ray meets of a panel, and how far off. */
export type Met = { item: Item; distance: number };

/** Things of a headset's own, which both hands can be on at once. */
export type Panel = {
  meet: (raycaster: Raycaster) => Met | null;
  /** Lights what the hands are on, and nothing else */
  light: (items: readonly (Item | null)[]) => void;
  /** Has it seen from where the eyes are, if it is not hung for one place */
  faceTo?: (camera: PerspectiveCamera) => void;
};

const hits: Intersection[] = [];

/** Where a ray first meets an object, or null. */
export const meetObject = (
  raycaster: Raycaster,
  object: Object3D,
): Intersection | null => {
  hits.length = 0;
  raycaster.intersectObject(object, false, hits);

  return hits[0] ?? null;
};

/** The nearest of what some panels have on a ray. */
export const meetFirst = (
  raycaster: Raycaster,
  panels: readonly Panel[],
): Met | null => {
  let first: Met | null = null;

  for (const panel of panels) {
    const met = panel.meet(raycaster);

    if (met && (!first || met.distance < first.distance)) first = met;
  }

  return first;
};
