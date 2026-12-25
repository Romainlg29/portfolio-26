import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect, useRef } from "react";
import { furthestPoints, placeOutline, useHoverOutline } from "@/access";
import { useEngines } from "@/jet/engines";
import { navigate } from "@/router";
import { useInstance } from "@/scene/useInstance";
import { ButtonRig } from "./ButtonRig";
import { onJetButton } from "./buttonPresses";
import { useDesk } from "./deskContext";

const PRESS_MILLISECONDS = 220;
const LEAVE_MILLISECONDS = 460;

/** Starts the engines, or stops them if they run or are about to. */
const switchEngines = (): void => {
  const { phase, start, stop } = useEngines.getState();

  if (phase === "off" || phase === "stopping") start();
  else stop();
};

/**
 * The guarded button: its cover lifts, it goes down, and the engines start or
 * stop, seen from their bench.
 */
export const JetButton: FC = () => {
  const { button } = useDesk();
  const invalidate = useThree((state) => state.invalidate);
  const rig = useInstance(() => new ButtonRig(button), [button]);
  const isPressed = useRef(false);
  const hover = useHoverOutline("button");

  useFrame((_state, deltaSeconds) => {
    if (rig.update(deltaSeconds)) invalidate();
  });

  const press = useCallback(() => {
    if (isPressed.current) return;

    isPressed.current = true;
    rig.liftGuard();
    setTimeout(() => {
      rig.press();
      switchEngines();
      invalidate();
    }, PRESS_MILLISECONDS);
    setTimeout(() => {
      isPressed.current = false;
      rig.release();
      navigate("/bench");
      invalidate();
    }, LEAVE_MILLISECONDS);
    invalidate();
  }, [rig, invalidate]);
  const click = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      // The jet is behind it, and answers too
      event.stopPropagation();
      press();
    },
    [press],
  );

  useEffect(() => onJetButton(press), [press]);
  useEffect(
    () =>
      placeOutline("button", () => [
        { node: button, points: furthestPoints(button), look: "solid" },
      ]),
    [button],
  );

  return <primitive object={button} onClick={click} {...hover} />;
};
