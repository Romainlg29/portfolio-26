import { Airframe, fighterControls } from "@aeronautic/controls";
import { Flight } from "@aeronautic/core";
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

  const rig = new Airframe(model, { animations, flight });
  const controls = fighterControls(rig);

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

/** Longer than any leg takes to fold, in steps. */
const FOLDING_STEPS = 100;
const STEP_SECONDS = 0.1;
/** What holds the wheels on the ground, and stays there. */
const CHOCKS = /^GEAR_Chocks/;

/**
 * Poses a model as it flies, its gear folded away, and leaves it so: whatever
 * is joined after this is joined where it flies.
 */
export const poseInFlight = (
  model: Object3D,
  animations: readonly AnimationClip[],
): void => {
  const chocks: Object3D[] = [];
  const poses: { node: Object3D; after: Object3D }[] = [];
  const rig = new Airframe(model, {
    animations,
    flight: new Flight({ gear: 0, throttle: 0 }),
  });
  const controls = fighterControls(rig);

  for (let step = 0; step < FOLDING_STEPS; step += 1) rig.update(STEP_SECONDS);
  model.traverse((node) => {
    poses.push({ node, after: node.clone(false) });
    if (CHOCKS.test(node.name)) chocks.push(node);
  });
  controls.dispose();
  // Which puts back what its clips moved
  rig.dispose();
  for (const { node, after } of poses) {
    node.position.copy(after.position);
    node.quaternion.copy(after.quaternion);
    node.scale.copy(after.scale);
  }
  for (const chock of chocks) chock.removeFromParent();
  model.updateWorldMatrix(true, true);
};
