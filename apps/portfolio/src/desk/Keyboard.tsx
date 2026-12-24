import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { type FC, useCallback, useEffect, useRef } from "react";
import { loadTexture } from "@/loading";
import { useInstance } from "@/scene/useInstance";
import { useDesk } from "./deskContext";
import { KeyboardRig } from "./KeyboardRig";
import { findLayout, keyOfCode, type KeyLayout } from "./keys";
import { onTap } from "./taps";

const TAP_MILLISECONDS = 90;

/** Presses a key as the real keyboard would, so whatever listens hears it. */
const strike = (code: string, layout: KeyLayout): void => {
  const options = { code, key: keyOfCode(code, layout), bubbles: true };

  window.dispatchEvent(new KeyboardEvent("keydown", options));
  setTimeout(
    () => window.dispatchEvent(new KeyboardEvent("keyup", options)),
    TAP_MILLISECONDS,
  );
};

/** The keyboard on the desk: its keys follow the visitor's, and can be tapped. */
export const Keyboard: FC = () => {
  const { keys } = useDesk();
  const invalidate = useThree((state) => state.invalidate);
  const rig = useInstance(() => new KeyboardRig(keys), [keys]);
  const layout = useRef<KeyLayout>("qwerty");

  useEffect(() => {
    void findLayout().then(async (found) => {
      layout.current = found;
      if (found === "qwerty") return;

      rig.print(await loadTexture("/textures/hangar/legends_azerty.webp"));
      invalidate();
    });
  }, [rig, invalidate]);

  useEffect(() => {
    const onKeyDown = ({ code }: KeyboardEvent) => {
      if (rig.press(code)) invalidate();
    };
    const onKeyUp = ({ code }: KeyboardEvent) => {
      rig.release(code);
      invalidate();
    };
    const onBlur = () => {
      rig.releaseAll();
      invalidate();
    };
    const stopTaps = onTap((code) => {
      if (rig.press(code)) invalidate();
      setTimeout(() => {
        rig.release(code);
        invalidate();
      }, TAP_MILLISECONDS);
    });

    addEventListener("keydown", onKeyDown);
    addEventListener("keyup", onKeyUp);
    addEventListener("blur", onBlur);

    return () => {
      stopTaps();
      removeEventListener("keydown", onKeyDown);
      removeEventListener("keyup", onKeyUp);
      removeEventListener("blur", onBlur);
    };
  }, [rig, invalidate]);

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

  return <primitive object={rig.mesh} onPointerDown={onPointerDown} />;
};
