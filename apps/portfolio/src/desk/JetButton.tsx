import { useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect } from "react";
import { navigate } from "@/router";
import { useInstance } from "@/scene/useInstance";
import { ButtonRig } from "./ButtonRig";
import { useDesk } from "./deskContext";

const PRESS_MILLISECONDS = 220;
const LEAVE_MILLISECONDS = 460;

/** The guarded button: its cover lifts, it goes down, and the jet is there. */
export const JetButton: FC = () => {
  const { button } = useDesk();
  const invalidate = useThree((state) => state.invalidate);
  const canvas = useThree((state) => state.gl.domElement);
  const rig = useInstance(() => new ButtonRig(button), [button]);

  useFrame((_state, deltaSeconds) => {
    if (rig.update(deltaSeconds)) invalidate();
  });

  const press = useCallback(() => {
    rig.liftGuard();
    setTimeout(() => {
      rig.press();
      invalidate();
    }, PRESS_MILLISECONDS);
    setTimeout(() => {
      rig.release();
      navigate("/jet");
    }, LEAVE_MILLISECONDS);
    invalidate();
  }, [rig, invalidate]);

  const point = useCallback(() => {
    canvas.style.cursor = "pointer";
  }, [canvas]);
  const leave = useCallback(() => {
    canvas.style.cursor = "";
  }, [canvas]);

  useEffect(() => leave, [leave]);

  return (
    <primitive
      object={button}
      onClick={press}
      onPointerOver={point}
      onPointerOut={leave}
    />
  );
};
