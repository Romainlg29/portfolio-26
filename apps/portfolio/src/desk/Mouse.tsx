import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { useInstance } from "@aeronautic/core/react";
import { playCue } from "@/sound/cues";
import { MOUSE_AT } from "@/sound/places";
import { useDesk } from "./deskContext";
import { MouseRig } from "./MouseRig";
import { useIsAtComputer } from "./useIsAtComputer";

/** The mouse on the desk, moving, clicking and scrolling with the visitor's. */
export const Mouse: FC = () => {
  const { mouse, cord } = useDesk();
  const invalidate = useThree((state) => state.invalidate);
  const isAtComputer = useIsAtComputer();
  const rig = useInstance(() => new MouseRig(mouse, cord), [mouse, cord]);

  useEffect(() => {
    if (!isAtComputer) return;

    const onMove = ({ clientX, clientY }: PointerEvent) => {
      rig.moveTo(
        (clientX / innerWidth) * 2 - 1,
        1 - (clientY / innerHeight) * 2,
      );
      invalidate();
    };
    const onButton = ({ button, type }: PointerEvent) => {
      rig.setButton(button === 2 ? 1 : 0, type === "pointerdown");
      if (type === "pointerdown") playCue("mouse", MOUSE_AT);
      invalidate();
    };
    const onWheel = ({ deltaY }: WheelEvent) => {
      rig.roll(deltaY);
      invalidate();
    };

    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onButton, { passive: true });
    addEventListener("pointerup", onButton, { passive: true });
    addEventListener("wheel", onWheel, { passive: true });

    return () => {
      rig.rest();
      invalidate();
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onButton);
      removeEventListener("pointerup", onButton);
      removeEventListener("wheel", onWheel);
    };
  }, [rig, isAtComputer, invalidate]);

  useFrame((_state, deltaSeconds) => {
    if (rig.update(deltaSeconds)) invalidate();
  });

  return <primitive object={mouse} />;
};
