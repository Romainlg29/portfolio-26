import type { FC } from "react";
import { useJetSettings } from "../settings";
import { describeControl } from "./controlPose";
import { controlNamed } from "./controls";
import { useScreenPower } from "./screenPower";
import { CONTROL_LABEL } from "./useActiveControl";
import { useCockpit } from "./useCockpit";

/** The name of the control under the pointer: the scene moves it there. */
export const ControlLabel: FC = () => {
  const active = useCockpit((state) => state.active);

  // Read again when what it says of the control changes
  useCockpit((state) => state.switchedOn);
  useCockpit((state) => state.knobs);
  useJetSettings((state) => state.isCanopyOpen);

  const isDark = useScreenPower((state) => state.isDark);
  const message = useCockpit((state) => state.message);
  const control = active && controlNamed(active);

  return (
    <p
      id={CONTROL_LABEL}
      className="control-label"
      aria-hidden
      hidden={!control}
    >
      {control && control.label}
      {control && <span>{describeControl(control)}</span>}
      {/* The screens cannot say it */}
      {control && isDark && <span>{message}</span>}
    </p>
  );
};
