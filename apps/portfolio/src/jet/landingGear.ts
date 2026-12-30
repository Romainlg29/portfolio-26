import { type Mesh, Object3D } from "three";
import { meshesOf } from "@/scene/meshesOf";

/** The clip that folds the legs away and shuts their doors. */
export const GEAR_CLIP = "ANIM_Gear_Retract";

/** The doors shut under the legs, all in one, to be hidden as they open. */
export const FOLDED_DOORS = "GEAR_Folded_Doors";

const DOORS = /^HINGE_Door_(?:Main|Nose)Gear/;
/** What turns with the legs, and what pushes them and their doors. */
const LEGS = /^(?:HINGE_Gear_|LINK_Gear_|LINK_Door_(?:Main|Nose)Gear)/;
/** What the clip leaves alone, and the ground turns. */
const TURNED = /^CTRL_Gear_.*(?:_Wheel|_Wheel_C|_Steer)$/;

const isOf = (pattern: RegExp, mesh: Object3D): boolean => {
  for (let node: Object3D | null = mesh; node; node = node.parent) {
    if (pattern.test(node.name)) return true;
  }

  return false;
};

/** Takes a mesh out, and leaves what a clip or a rig looks for by its name. */
const takeOut = (mesh: Mesh): void => {
  if (mesh.children.length === 0) mesh.removeFromParent();
  else mesh.userData = { ...mesh.userData, visible_default: false };
};

/**
 * Leaves of a jet that flies with its gear away only what is seen of it: the
 * doors, shut, which are then joined by themselves.
 * @param jet Posed in flight, its matrices up to date
 */
export const foldGearAway = (jet: Object3D): void => {
  const hinges: Object3D[] = [];

  jet.traverse((node) => {
    if (DOORS.test(node.name)) hinges.push(node);
  });
  for (const mesh of meshesOf(jet)) if (isOf(LEGS, mesh)) takeOut(mesh);
  // The simplest models have none that move
  if (hinges.length === 0) return;

  const doors = new Object3D();

  doors.name = FOLDED_DOORS;
  doors.userData = { group: "folded_doors" };
  jet.add(doors);
  for (const hinge of hinges) doors.attach(hinge);
  doors.updateMatrixWorld(true);
};

/**
 * Leaves of a jet only its legs, wheels and their doors, with all that the ground
 * turns to be joined by itself.
 */
export const keepOnlyGear = (jet: Object3D): void => {
  for (const mesh of meshesOf(jet)) {
    if (!isOf(LEGS, mesh) && !isOf(DOORS, mesh)) mesh.removeFromParent();
  }
  jet.traverse((node) => {
    if (TURNED.test(node.name)) {
      node.userData = { ...node.userData, group: "turned" };
    }
  });
};
