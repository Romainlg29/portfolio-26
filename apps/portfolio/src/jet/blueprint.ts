import { EdgesGeometry, type Mesh, type Object3D, Vector3 } from "three";
import type { Painter } from "@/consoles";
import { readNumber } from "@/scene/extras";
import { meshesOf } from "@/scene/meshesOf";
import { type PlanSurface, tracePlanSurfaces } from "./bench/planSurfaces";

/** Edges flatter than this are the skin's own curve, not a line of the jet. */
const CREASE_DEGREES = 32;
/** The jet from above. */
export type Blueprint = {
  /** Pairs of points, `x, z` in metres */
  lines: Float32Array;
  lengthMeters: number;
  spanMeters: number;
  /** Half way from its nose to its tail */
  middleZ: number;
  /** What moves on its wings */
  surfaces: readonly PlanSurface[];
};

const start = new Vector3();
const end = new Vector3();

const traceMesh = (mesh: Mesh, lines: number[]): void => {
  const edges = new EdgesGeometry(mesh.geometry, CREASE_DEGREES);
  const { position } = edges.attributes;

  for (let i = 0; i < position!.count; i += 2) {
    start.fromBufferAttribute(position!, i).applyMatrix4(mesh.matrixWorld);
    end.fromBufferAttribute(position!, i + 1).applyMatrix4(mesh.matrixWorld);
    // Its gear hangs under it, and would show through
    if (start.y > -0.9 && end.y > -0.9) {
      lines.push(start.x, start.z, end.x, end.z);
    }
  }

  edges.dispose();
};

/** Draws the jet's own creases, seen from above, off its model. */
export const traceBlueprint = (model: Object3D): Blueprint => {
  const lines: number[] = [];

  model.updateWorldMatrix(true, true);
  for (const mesh of meshesOf(model)) traceMesh(mesh, lines);

  const root = model.getObjectByName("ROOT_Jet")!;
  const along = lines.filter((_place, index) => index % 2 === 1);
  const nose = along.reduce((least, place) => Math.min(least, place));
  const tail = along.reduce((most, place) => Math.max(most, place));

  return {
    lines: new Float32Array(lines),
    lengthMeters: readNumber(root, "length_m"),
    spanMeters: readNumber(root, "span_m"),
    middleZ: (nose + tail) / 2,
    surfaces: tracePlanSurfaces(model),
  };
};

/** Draws it nose up round a point, `length` units long. */
export const paintBlueprint = (
  { context }: Pick<Painter, "context">,
  { lines, lengthMeters, middleZ }: Blueprint,
  center: { x: number; y: number },
  length: number,
): void => {
  const scale = length / lengthMeters;

  context.strokeStyle = "#8d9298";
  context.lineWidth = 0.7;
  context.beginPath();

  for (let i = 0; i < lines.length; i += 4) {
    context.moveTo(
      center.x + lines[i]! * scale,
      center.y + (lines[i + 1]! - middleZ) * scale,
    );
    context.lineTo(
      center.x + lines[i + 2]! * scale,
      center.y + (lines[i + 3]! - middleZ) * scale,
    );
  }

  context.stroke();
};
