import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect, useRef } from "react";
import { furthestPoints, placeOutline, useHoverOutline } from "@/access";
import { showGroup } from "@/jet/bench/useBench";
import { areEnginesOn, switchEverything } from "@/jet/power";
import { navigate } from "@/router";
import { useInstance } from "@aeronautic/core/react";
import { playCue } from "@/sound/cues";
import { RED_BUTTON_AT } from "@/sound/places";
import { ButtonRig } from "./ButtonRig";
import { onJetButton } from "./buttonPresses";
import { useDesk } from "./deskContext";

const PRESS_MILLISECONDS = 220;
const LEAVE_MILLISECONDS = 460;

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
    playCue("guard", RED_BUTTON_AT);
    setTimeout(() => {
      rig.press();
      playCue("button", RED_BUTTON_AT);
      if (!areEnginesOn()) showGroup("start-up");
      switchEverything();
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
