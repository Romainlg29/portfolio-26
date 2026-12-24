import { useEffect } from "react";
import { isCalm } from "@/scene/isCalm";

type OrientationPermission = { requestPermission?: () => Promise<string> };

const TILT_RANGE_DEGREES = 20;

const clamp = (value: number): number => Math.min(1, Math.max(-1, value));

/** iOS only gives the gyroscope after a tap, and asks for it. */
const askForOrientation = (): void => {
  const orientation = window.DeviceOrientationEvent as
    | (typeof DeviceOrientationEvent & OrientationPermission)
    | undefined;

  void orientation?.requestPermission?.().catch(() => null);
};

/**
 * Follows the pointer, or on a phone how it is held, from -1 to 1 across and
 * up the window. A phone's rest is however it was held first. It stays still
 * for who asked for less motion.
 */
export const usePointerSway = (
  onSway: (across: number, up: number) => void,
): void => {
  useEffect(() => {
    if (isCalm()) return;

    let restTilt: number | null = null;

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;

      onSway(
        (event.clientX / innerWidth) * 2 - 1,
        1 - (event.clientY / innerHeight) * 2,
      );
    };

    const onOrientation = ({ beta, gamma }: DeviceOrientationEvent) => {
      if (beta === null || gamma === null) return;

      restTilt ??= beta;
      onSway(
        clamp(gamma / TILT_RANGE_DEGREES),
        clamp((beta - restTilt) / TILT_RANGE_DEGREES),
      );
    };

    addEventListener("pointermove", onPointerMove, { passive: true });
    if (matchMedia("(pointer: coarse)").matches) {
      addEventListener("deviceorientation", onOrientation);
      addEventListener("pointerup", askForOrientation, { once: true });
    }

    return () => {
      removeEventListener("pointermove", onPointerMove);
      removeEventListener("deviceorientation", onOrientation);
      removeEventListener("pointerup", askForOrientation);
    };
  }, [onSway]);
};
