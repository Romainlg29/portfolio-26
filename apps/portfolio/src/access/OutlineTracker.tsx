import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect, useMemo } from "react";
import { type Camera, MathUtils, Vector3 } from "three";
import { useShallow } from "zustand/react/shallow";
import { bracketPath, framePath, type Quad } from "./brackets";
import { labelId, pathId } from "./outlineIds";
import {
  type OutlineName,
  outlinesOf,
  type Shape,
  shapesOf,
  useOutlines,
} from "./outlined";

/** Nearer the window's edge than this, nothing is drawn round a thing. */
const MARGIN = 14;
const LABEL_GAP = 14;

const projected = new Vector3();
const quad: Quad = new Float64Array(8);

type Bounds = { left: number; top: number; right: number; bottom: number };
type Size = { width: number; height: number };

/**
 * Finds where a shape is in the window, and writes the corners of what goes
 * round it in `quad`.
 * @returns Its bounds, or null when some of it is behind the camera
 */
const project = (
  { node, points, look }: Shape,
  camera: Camera,
  { width, height }: Size,
): Bounds | null => {
  const bounds = {
    left: Infinity,
    top: Infinity,
    right: -Infinity,
    bottom: -Infinity,
  };

  for (let index = 0; index < points.length; index += 1) {
    projected.copy(points[index]!);
    if (node) projected.applyMatrix4(node.matrixWorld);
    projected.project(camera);
    if (projected.z > 1) return null;

    const x = ((projected.x + 1) / 2) * width;
    const y = ((1 - projected.y) / 2) * height;

    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.bottom = Math.max(bounds.bottom, y);
    if (look !== "solid") {
      quad[index * 2] = x;
      quad[index * 2 + 1] = y;
    }
  }

  if (look === "solid") {
    const left = Math.max(bounds.left, MARGIN);
    const top = Math.max(bounds.top, MARGIN);
    const right = Math.min(bounds.right, width - MARGIN);
    const bottom = Math.min(bounds.bottom, height - MARGIN);

    quad.set([left, top, right, top, right, bottom, left, bottom]);
  }

  return bounds;
};

/** Puts a name over what it names, and within the window. */
const moveLabel = (
  label: HTMLElement,
  { left, top }: Bounds,
  { width, height }: Size,
): void => {
  // It has no size before it is seen
  label.dataset.placed = "";

  const { offsetWidth, offsetHeight } = label;
  const x = MathUtils.clamp(left - 6, MARGIN, width - offsetWidth - MARGIN);
  const y = MathUtils.clamp(
    top - LABEL_GAP - offsetHeight,
    MARGIN,
    height - offsetHeight - MARGIN,
  );

  label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
};

const draw = (
  name: OutlineName,
  shapes: readonly Shape[],
  camera: Camera,
  size: Size,
): void => {
  const path = document.querySelector(`#${pathId(name)}`);
  const label = document.querySelector<HTMLElement>(`#${labelId(name)}`);
  let line = "";
  let first: Bounds | null = null;

  if (!path || !label) return;

  for (const shape of shapes) {
    const bounds = project(shape, camera, size);

    if (bounds === null) continue;

    line += shape.look === "tab" ? framePath(quad) : bracketPath(quad);
    first ??= bounds;
  }

  path.setAttribute("d", line);
  if (first) moveLabel(label, first, size);
};

/**
 * Keeps each outline on what it is round, in every frame that is drawn. The
 * lines are the page's, not the scene's: they need no shader, and stay a hair
 * wide at any distance.
 */
export const OutlineTracker: FC = () => {
  const names = useOutlines(useShallow(outlinesOf));
  const invalidate = useThree((state) => state.invalidate);
  const outlined = useMemo(
    () => names.map((name) => ({ name, shapes: shapesOf(name) })),
    [names],
  );

  useEffect(() => invalidate(), [outlined, invalidate]);

  useFrame(({ camera, size }) => {
    if (outlined.length === 0) return;

    // The camera has just moved, and is only read by the renderer after this
    camera.updateMatrixWorld();
    for (const { name, shapes } of outlined) draw(name, shapes, camera, size);
  });

  return null;
};
