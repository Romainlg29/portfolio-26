import type { ControlRig } from "@aeronautic/controls";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { type Camera, MathUtils, type Object3D, Vector3 } from "three";
import { useLook } from "@/camera";
import { litControl, NONE } from "./ControlMaterial";
import { type ControlId, controlNamed } from "./controls";
import { boneIndexOf, touchBoxOf } from "./joinControls";
import { useCockpit } from "./useCockpit";

/** The element that names the control under the pointer. */
export const CONTROL_LABEL = "control-label";

/** Nearer the window's middle than this, the head need not turn. */
const IN_SIGHT = 0.75;
const LABEL_GAP_PIXELS = 14;
const LABEL_SELECTOR = `#${CONTROL_LABEL}`;

const middle = new Vector3();
const eye = new Vector3();

/** Where a control's middle is in the scene, or null for one not there. */
const middleOf = (
  rig: ControlRig,
  id: ControlId,
): { node: Object3D; at: Vector3 } | null => {
  const node = rig.root.getObjectByName(controlNamed(id).node);
  const box = node && touchBoxOf(node);

  return box
    ? { node, at: box.getCenter(middle).applyMatrix4(node.matrixWorld) }
    : null;
};

/** Turns the head to what the keyboard came to, if it is not in sight. */
const lookAt = (at: Vector3, camera: Camera): void => {
  const seen = eye.copy(at).project(camera);
  const isAhead = seen.z < 1;

  if (isAhead && Math.max(Math.abs(seen.x), Math.abs(seen.y)) < IN_SIGHT) {
    return;
  }

  const { yawRadians, pitchRadians, turnTo } = useLook.getState();

  camera.getWorldDirection(eye);

  const yawNow = Math.atan2(-eye.x, -eye.z);
  const pitchNow = Math.asin(MathUtils.clamp(eye.y, -1, 1));
  const toControl = eye.setFromMatrixPosition(camera.matrixWorld).sub(at);
  const away = Math.hypot(toControl.x, toControl.z);

  turnTo({
    yawRadians: yawRadians + Math.atan2(toControl.x, toControl.z) - yawNow,
    pitchRadians: pitchRadians + Math.atan2(-toControl.y, away) - pitchNow,
  });
};

/** Puts the name over its control, and within the window. */
const moveLabel = (
  label: HTMLElement,
  { x, y }: Vector3,
  { width, height }: { width: number; height: number },
): void => {
  const half = label.offsetWidth / 2 + LABEL_GAP_PIXELS;
  const left = MathUtils.clamp(((x + 1) / 2) * width, half, width - half);
  const top = Math.min(((1 - y) / 2) * height, height - LABEL_GAP_PIXELS);

  label.style.transform = `translate(${left}px, ${top - LABEL_GAP_PIXELS * 2}px) translate(-50%, -100%)`;
};

/** Lights the control that is active, and keeps its name beside it. */
export const useActiveControl = (rig: ControlRig, isSeated: boolean): void => {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    if (!isSeated) return;

    const stop = useCockpit.subscribe(({ active, sought }, before) => {
      if (active !== before.active) {
        const node = active
          ? rig.root.getObjectByName(controlNamed(active).node)
          : undefined;

        litControl.value = (node && boneIndexOf(node)) ?? NONE;
        invalidate();
      }
      if (sought !== null && sought !== before.sought) {
        const found = middleOf(rig, sought);

        if (found) lookAt(found.at, camera);
      }
    });

    return () => {
      stop();
      litControl.value = NONE;
      useCockpit.setState({ active: null });
    };
  }, [rig, isSeated, camera, invalidate]);

  useFrame(({ size }) => {
    const { active } = useCockpit.getState();

    if (!isSeated || active === null) return;

    const label = document.querySelector<HTMLElement>(LABEL_SELECTOR);
    const found = middleOf(rig, active);

    if (!label || !found) return;

    moveLabel(label, found.at.project(camera), size);
  });
};
