import {
  Box3,
  Object3D,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  type Vector3Tuple,
  type Vector4Tuple,
} from "three";
import { describe, expect, it, vi } from "vitest";
import { Tears } from "@/dogfight/combat/Tears";
import type { Combat } from "@/dogfight/combat/Combat";
import { HeadLook } from "@/dogfight/combat/HeadLook";
import { PilotCamera } from "@/dogfight/scene/PilotCamera";
import { SeatHand } from "@/dogfight/seat/SeatHand";
import { isCovered } from "@/jet/cockpit/actions";
import { CockpitAim } from "@/jet/cockpit/CockpitAim";
import { type Control, controls } from "@/jet/cockpit/controls";
import { controlOf, touchBoxOf } from "@/jet/cockpit/joinControls";
import { useCockpit } from "@/jet/cockpit/useCockpit";
import { readGlb } from "../scripts/glb";

type PlacedNode = {
  name?: string;
  mesh?: number;
  children?: number[];
  translation?: Vector3Tuple;
  rotation?: Vector4Tuple;
  scale?: Vector3Tuple;
  extras?: object;
};
type Description = {
  nodes: PlacedNode[];
  meshes: { primitives: { attributes: { POSITION: number } }[] }[];
  accessors: { min: Vector3Tuple; max: Vector3Tuple }[];
  scenes: { nodes: number[] }[];
};

const JET = new URL("../public/models/jet-0.glb", import.meta.url).pathname;
const SIZE = { clientWidth: 1440, clientHeight: 900 };
const STILL = { lookRight: 0, lookUp: 0, isZooming: false } as const;
/** Long enough for the head to be where it is meant to be. */
const SETTLES_SECONDS = 10;
/** The head leans as it turns, so that it takes some goes to look at a place. */
const GOES = 12;
const PIXELS_A_RADIAN = 250;

/** The jet's nodes, its controls with their boxes and without their meshes. */
const readCockpit = (): Object3D => {
  const { nodes, meshes, accessors, scenes } = readGlb(JET)
    .gltf as unknown as Description;
  const boxed: { node: Object3D; box: Box3 }[] = [];

  const build = (index: number): Object3D => {
    const from = nodes[index]!;
    const node = new Object3D();

    node.name = from.name ?? "";
    node.userData = { ...from.extras };
    if (from.translation) node.position.fromArray(from.translation);
    if (from.rotation) node.quaternion.fromArray(from.rotation);
    if (from.scale) node.scale.fromArray(from.scale);
    if (from.mesh !== undefined) {
      const box = new Box3();

      for (const { attributes } of meshes[from.mesh]!.primitives) {
        const { min, max } = accessors[attributes.POSITION]!;

        box.expandByPoint(new Vector3(...min));
        box.expandByPoint(new Vector3(...max));
      }
      boxed.push({ node, box });
    }
    for (const child of from.children ?? []) node.add(build(child));

    return node;
  };

  const model = new Object3D();

  for (const index of scenes[0]!.nodes) model.add(build(index));
  model.updateMatrixWorld(true);

  for (const { node, box } of boxed) {
    const control = controlOf(node);

    if (!control) continue;

    const inControl = control.matrixWorld.clone().invert();

    box.applyMatrix4(inControl.multiply(node.matrixWorld));
    control.userData.touchBox = (touchBoxOf(control) ?? new Box3()).union(box);
  }

  return model;
};

const model = readCockpit();

/** Sits in a jet that flies level, with the mouse to look round with. */
const sitDown = () => {
  const head = new HeadLook();
  const own = {
    attitude: new Quaternion(),
    position: new Vector3(),
    velocity: new Vector3(),
    loadFactor: 1,
  };
  const combat = {
    own,
    head,
    onEvent: () => vi.fn<() => void>(),
    tears: new Tears(),
    landing: { onThump: () => vi.fn<() => void>(), rolls: 0, grinds: 0 },
  };
  const seat = new PilotCamera(combat as unknown as Combat, true);
  const camera = new PerspectiveCamera(
    58,
    SIZE.clientWidth / SIZE.clientHeight,
    0.01,
    100,
  );
  const hand = new SeatHand(head);

  hand.reachInto(
    new CockpitAim(SIZE as unknown as HTMLCanvasElement, camera, model, []),
  );

  const settle = (): void => {
    head.turn(STILL as never, own.attitude, null, SETTLES_SECONDS);
    seat.place(camera, 1);
  };

  /** Moves the mouse until a control is in the middle, or the neck stops. */
  const lookAt = ({ node }: Control): void => {
    const control = model.getObjectByName(node)!;
    const middle = touchBoxOf(control)!
      .getCenter(new Vector3())
      .applyMatrix4(control.matrixWorld);
    const away = new Vector3();

    for (let go = 0; go < GOES; go += 1) {
      settle();
      away.copy(middle).sub(camera.position);

      const { x: pitch, y: yaw } = camera.rotation.reorder("YXZ");
      const yawGoal = Math.atan2(-away.x, -away.z);
      const pitchGoal = Math.atan2(away.y, Math.hypot(away.x, away.z));

      head.drag(
        (yawGoal - yaw) * PIXELS_A_RADIAN,
        (pitch - pitchGoal) * PIXELS_A_RADIAN,
      );
    }
    settle();
  };

  return { hand, lookAt };
};

/** What a click is for: the stick flies, and a shut guard is in the way. */
const pressable = controls.filter(
  ({ id, kind, isOutOfSight }) =>
    kind !== "stick" && isOutOfSight !== true && !isCovered(id),
);

describe("a pilot who looks round with the mouse", () => {
  it.each(pressable)("can look at $label and press it", (control) => {
    const { hand, lookAt } = sitDown();

    lookAt(control);
    hand.lookAhead();

    expect(useCockpit.getState().active).toBe(control.id);
  });
});
