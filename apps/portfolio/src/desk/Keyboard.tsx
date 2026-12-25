import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect, useRef } from "react";
import { loadTexture } from "@/loading";
import { useInstance } from "@aeronautic/core/react";
import { useDesk } from "./deskContext";
import { KeyboardRig } from "./KeyboardRig";
import { findLayout, keyOfCode, type KeyLayout } from "./keys";
import { TAP_MILLISECONDS } from "./taps";
import { useIsAtComputer } from "./useIsAtComputer";
import { useTyping } from "./useTyping";

/** Presses a key as the real keyboard would, so whatever listens hears it. */
const strike = (code: string, layout: KeyLayout): void => {
  const options = { code, key: keyOfCode(code, layout), bubbles: true };

  window.dispatchEvent(new KeyboardEvent("keydown", options));
  setTimeout(
    () => window.dispatchEvent(new KeyboardEvent("keyup", options)),
    TAP_MILLISECONDS,
  );
};

/**
 * The keyboard on the desk. At the computer its keys follow the visitor's, and
 * can be tapped; from anywhere else it is a thing on a desk.
 */
export const Keyboard: FC = () => {
  const { keys } = useDesk();
  const invalidate = useThree((state) => state.invalidate);
  const isAtComputer = useIsAtComputer();
  const rig = useInstance(() => new KeyboardRig(keys), [keys]);
  const layout = useRef<KeyLayout>("qwerty");

  useEffect(() => {
    void findLayout().then(async (found) => {
      layout.current = found;
      if (found === "qwerty") return;

      rig.print(await loadTexture("/textures/hangar/legends_azerty.avif"));
      invalidate();
    });
  }, [rig, invalidate]);

  useTyping(rig, isAtComputer);

  useFrame((_state, deltaSeconds) => {
    if (rig.update(deltaSeconds)) invalidate();
  });

  const onPointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation();
      if (event.faceIndex == null) return;

      strike(rig.codeAt(event.faceIndex), layout.current);
    },
    [rig],
  );

  return (
    <primitive
      object={rig.mesh}
      onPointerDown={isAtComputer ? onPointerDown : undefined}
    />
  );
};
