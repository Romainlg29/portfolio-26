import { type Mesh, type Object3D, Vector3 } from "three";
import { readNumber } from "@/scene/extras";
import { codeOfNode } from "./keys";
import { MouseCord } from "./MouseCord";

export type MonitorSide = "left" | "right";

/** A key's cap, and where its legend is in the texture of all of them. */
export type KeyPart = {
  code: string;
  mesh: Mesh;
  travelMeters: number;
  legendOffset: readonly [number, number];
};

/** What moves or shows something on the desk, each in the scene's frame. */
export type DeskParts = {
  /** Everything else, as it was loaded */
  body: Object3D;
  screens: Readonly<Record<MonitorSide, Mesh>>;
  keys: readonly KeyPart[];
  mouse: Object3D;
  cord: MouseCord;
  button: Object3D;
};

const readKey = (code: string, node: Object3D): KeyPart => {
  const extras = node.userData as { legend_uv_offset: [number, number] };

  return {
    code,
    mesh: node as Mesh,
    travelMeters: readNumber(node, "travel_m"),
    legendOffset: extras.legend_uv_offset,
  };
};

/**
 * Takes a node out of a model, where it stands: it keeps its place in the
 * model's frame, for React to hold it and give it its events.
 */
const lift = <Node extends Object3D>(node: Node, root: Object3D): Node => {
  root.updateWorldMatrix(true, true);
  node.matrix.copy(root.matrixWorld).invert().multiply(node.matrixWorld);
  node.removeFromParent();
  node.matrix.decompose(node.position, node.quaternion, node.scale);

  return node;
};

/** The mouse's cord, in the frame it shares with the mouse, still in place. */
const readCord = (model: Object3D): MouseCord => {
  const mouse = model.getObjectByName("MOUSE_Root");
  const desk = model.getObjectByName("DESK_Static");

  if (!mouse || !desk) {
    throw new Error("The desk has no MOUSE_Root or no DESK_Static");
  }

  return new MouseCord(desk as Mesh, mouse.position);
};

/**
 * Finds the desk's parts by the names agreed with the model, and takes each
 * out of it.
 */
export const readDesk = (model: Object3D): DeskParts => {
  const take = (name: string): Object3D => {
    const node = model.getObjectByName(name);

    if (node === undefined) {
      throw new Error(`The desk has no ${name}: check the desk's export`);
    }

    return lift(node, model);
  };
  const keys: KeyPart[] = [];
  const cord = readCord(model);

  model.traverse((node) => {
    const code = codeOfNode(node.name);

    if (code !== null) keys.push(readKey(code, node));
  });

  return {
    body: model,
    screens: {
      left: take("SCREEN_Left") as Mesh,
      right: take("SCREEN_Right") as Mesh,
    },
    keys: keys.map((key) => ({ ...key, mesh: lift(key.mesh, model) })),
    mouse: take("MOUSE_Root"),
    cord,
    button: take("BUTTON_Jet_Root"),
  };
};

const corner = new Vector3();
const across = new Vector3();
const down = new Vector3();
const origin = new Vector3();

/** Where a point of a flat screen's coordinates is, in the scene. */
const locate = (
  mesh: Mesh,
  column: number,
  row: number,
  into: Vector3,
): Vector3 => {
  const { position, uv } = mesh.geometry.attributes;
  let nearest = Infinity;

  for (let i = 0; i < uv!.count; i += 1) {
    const distance =
      Math.abs(uv!.getX(i) - column) + Math.abs(uv!.getY(i) - row);

    if (distance < nearest) {
      nearest = distance;
      corner.fromBufferAttribute(position!, i);
    }
  }

  return into.copy(corner).applyMatrix4(mesh.matrixWorld);
};

/** A part of a screen, as shares of its width and its height, going down. */
export type ScreenBox = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

const WHOLE: ScreenBox = { left: 0, top: 0, right: 1, bottom: 1 };

/** The four corners of a part of a screen in the scene, going round it. */
export const screenCorners = (
  mesh: Mesh,
  { left, top, right, bottom }: ScreenBox = WHOLE,
): Vector3[] => {
  mesh.updateWorldMatrix(true, false);
  locate(mesh, 0, 0, origin);
  locate(mesh, 1, 0, across).sub(origin);
  locate(mesh, 0, 1, down).sub(origin);

  const at = (column: number, row: number): Vector3 =>
    origin.clone().addScaledVector(across, column).addScaledVector(down, row);

  return [at(left, top), at(right, top), at(right, bottom), at(left, bottom)];
};

/** Where a screen is in the scene, by the corners of its coordinates. */
export const placeScreen = (mesh: Mesh) => {
  mesh.updateWorldMatrix(true, false);
  locate(mesh, 0, 0, origin);
  locate(mesh, 1, 0, across).sub(origin);
  locate(mesh, 0, 1, down).sub(origin);

  const center = origin
    .clone()
    .addScaledVector(across, 0.5)
    .addScaledVector(down, 0.5);

  return {
    center: center.toArray(),
    normal: down.clone().cross(across).normalize().toArray(),
    widthMeters: across.length(),
    heightMeters: down.length(),
  };
};
