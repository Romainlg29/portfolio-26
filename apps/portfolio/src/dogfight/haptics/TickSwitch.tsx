import type { FC } from "react";
import { useControls } from "../input/useControls";
import { canTick, isVibrationOn } from "./vibration";

/** React's types do not know Safari's attribute. */
const asSwitch = { switch: "" };

/**
 * Lies unseen over a key of an iPhone. The finger flips it, and the phone
 * ticks. The key hears the finger first, and does not depend on it.
 */
export const TickSwitch: FC = () => {
  const isOn = useControls((controls) => isVibrationOn(controls.isVibrationOn));

  if (!isOn || !canTick()) return null;

  return (
    <input
      type="checkbox"
      className="touch-tick"
      tabIndex={-1}
      aria-hidden
      {...asSwitch}
    />
  );
};
