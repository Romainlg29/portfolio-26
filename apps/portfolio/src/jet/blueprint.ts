import { EdgesGeometry, type Mesh, type Object3D, Vector3 } from "three";
import type { Painter } from "@/consoles";
import { meshesOf } from "@/scene/meshesOf";

/** Edges flatter than this are the skin's own curve, not a line of the jet. */
const CREASE_DEGREES = 32;
/** The jet's length, nose to tail, and its middle along it, in metres. */
export const LENGTH_METERS = 18.05;
const MIDDLE_Z = -0.6;

/** The jet from above: pairs of points, `x, z` in metres. */
export type Blueprint = Float32Array;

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

  return new Float32Array(lines);
};

/** Draws it nose up round a point, `length` units long. */
export const paintBlueprint = (
  painter: Painter,
  blueprint: Blueprint,
  center: { x: number; y: number },
  length: number,
): void => {
  const scale = length / LENGTH_METERS;
  const { context } = painter;

  context.strokeStyle = "#8d9298";
  context.lineWidth = 0.7;
  context.beginPath();

  for (let i = 0; i < blueprint.length; i += 4) {
    context.moveTo(
      center.x + blueprint[i]! * scale,
      center.y + (blueprint[i + 1]! - MIDDLE_Z) * scale,
    );
    context.lineTo(
      center.x + blueprint[i + 2]! * scale,
      center.y + (blueprint[i + 3]! - MIDDLE_Z) * scale,
    );
  }

  context.stroke();
};
