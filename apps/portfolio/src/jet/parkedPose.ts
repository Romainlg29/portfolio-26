import { ControlRig, fighter_controls } from "@aeronautic/controls";
import type { AnimationClip, Object3D } from "three";
import { flight } from "./settings";

/**
 * Poses a model as aeronautic does the parked jet, its gear down and its gear
 * doors open, for as long as some work reads it. The model comes shut, and is
 * left as it came: its controls are measured from there.
 */
export const whileParked = async (
  model: Object3D,
  animations: readonly AnimationClip[],
  work: () => Promise<void>,
): Promise<void> => {
  const poses: { node: Object3D; before: Object3D }[] = [];

  model.traverse((node) => {
    poses.push({ node, before: node.clone(false) });
  });

  const rig = new ControlRig(model, { animations, source: flight });
  const controls = fighter_controls(rig);

  rig.update(0);
  model.updateWorldMatrix(true, true);
  await work();
  controls.dispose();
  rig.dispose();

  for (const { node, before } of poses) {
    node.position.copy(before.position);
    node.quaternion.copy(before.quaternion);
    node.scale.copy(before.scale);
  }
};
