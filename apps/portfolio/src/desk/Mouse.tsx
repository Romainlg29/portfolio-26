import { useThree } from "@react-three/fiber";
import { type FC, useEffect } from "react";
import { useInstance } from "@/scene/useInstance";
import { useDesk } from "./deskContext";
import { MouseRig } from "./MouseRig";

/** The mouse on the desk, moving, clicking and scrolling with the visitor's. */
export const Mouse: FC = () => {
  const { mouse } = useDesk();
  const invalidate = useThree((state) => state.invalidate);
  const rig = useInstance(() => new MouseRig(mouse), [mouse]);

  useEffect(() => {
    const onMove = ({ clientX, clientY }: PointerEvent) => {
      rig.moveTo(
        (clientX / innerWidth) * 2 - 1,
        1 - (clientY / innerHeight) * 2,
      );
      invalidate();
    };
    const onButton = ({ button, type }: PointerEvent) => {
      rig.setButton(button === 2 ? 1 : 0, type === "pointerdown");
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
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onButton);
      removeEventListener("pointerup", onButton);
      removeEventListener("wheel", onWheel);
    };
  }, [rig, invalidate]);

  return <primitive object={mouse} />;
};
