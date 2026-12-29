import type { Object3D, Vector3 } from "three";
import { create } from "zustand";
import type { PageName } from "@/router";

/** What can be outlined in the scene: a page is its monitor, and its tab. */
export type OutlineName = PageName | "button" | "jet" | "canopy";

/** Something of the scene, by points round it. */
export type Shape = {
  /** Whose frame the points are in; null for the scene's */
  node: Object3D | null;
  points: readonly Vector3[];
  /**
   * `panel` and `tab` are flat, and their four points go round them: the first
   * gets brackets on its corners, the second a line. A `solid` gets brackets
   * round all of its points, square to the window.
   */
  look: "panel" | "tab" | "solid";
};

type Outlines = {
  /** What the keyboard is on */
  focused: OutlineName | null;
  /** What the mouse is on */
  hovered: OutlineName | null;
  /** What is shown to a new visitor, until the first of the others */
  traced: readonly OutlineName[];
};

/** What is outlined now. */
export const useOutlines = create<Outlines>()(() => ({
  focused: null,
  hovered: null,
  traced: [],
}));

/** Every outline there is to draw, each once. */
export const outlinesOf = ({
  focused,
  hovered,
  traced,
}: Outlines): OutlineName[] => [
  ...new Set([focused, hovered, ...traced].filter((name) => name !== null)),
];

export const focusOutline = (focused: OutlineName | null): void =>
  useOutlines.setState({ focused, traced: [] });

export const hoverOutline = (hovered: OutlineName): void => {
  if (useOutlines.getState().hovered !== hovered) {
    useOutlines.setState({ hovered, traced: [] });
  }
};

/** Takes the mouse off something, unless it is on something else already. */
export const leaveOutline = (name: OutlineName): void =>
  useOutlines.setState(({ hovered }) => ({
    hovered: hovered === name ? null : hovered,
  }));

export const traceOutlines = (traced: readonly OutlineName[]): void =>
  useOutlines.setState({ traced });

/** Nothing of a place is outlined once it is left. */
export const clearOutlines = (): void =>
  useOutlines.setState({ focused: null, hovered: null, traced: [] });

const finders = new Map<OutlineName, () => readonly Shape[]>();

/**
 * Says how to find what a name stands for. It is only looked for when it is
 * outlined.
 * @returns What to call when it is gone
 */
export const placeOutline = (
  name: OutlineName,
  find: () => readonly Shape[],
): (() => void) => {
  finders.set(name, find);

  return () => {
    if (finders.get(name) === find) finders.delete(name);
  };
};

/** The same function for as long as the thing is the same one. */
export const finderOf = (
  name: OutlineName,
): (() => readonly Shape[]) | undefined => finders.get(name);

export const shapesOf = (name: OutlineName): readonly Shape[] =>
  finders.get(name)?.() ?? [];
