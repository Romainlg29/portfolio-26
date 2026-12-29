import { type Camera, type Mesh, Raycaster, Vector2 } from "three";
import type { Console } from "@/consoles";

/** One of the cockpit's screens: what is on it, and the mesh it is on. */
export type CockpitScreen = {
  mesh: Mesh;
  console: Console;
  /** Where its glass draws the mark that a thumb moves, for one that has it */
  mark?: Vector2;
};

/** A point of a screen, as shares of it. */
export type ScreenPoint = {
  screen: CockpitScreen;
  across: number;
  down: number;
};

const raycaster = new Raycaster();
const pointer = new Vector2();

/** The point of a screen at a place of the window, if there is one there. */
export const screenPointAt = (
  screens: readonly CockpitScreen[],
  camera: Camera,
  x: number,
  y: number,
): ScreenPoint | null => {
  pointer.set(x * 2 - 1, 1 - y * 2);
  raycaster.setFromCamera(pointer, camera);

  for (const screen of screens) {
    const uv = raycaster.intersectObject(screen.mesh, false)[0]?.uv;

    if (uv) return { screen, across: uv.x, down: uv.y };
  }

  return null;
};
