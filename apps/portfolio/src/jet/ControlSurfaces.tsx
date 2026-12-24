import { useFlight } from "@aeronautic/core/react";
import { type ChangeEvent, type FC, useCallback, useMemo } from "react";
import type { ControlName } from "./checkSequence";
import { moveControl, useJetSettings } from "./settings";

/** Enough for a slider to follow the control check without a render a frame. */
const FOLLOW = { hz: 20 };

const Control: FC<{ name: ControlName; label: string; minimum: -1 | 0 }> = ({
  name,
  label,
  minimum,
}) => {
  const value = useFlight(
    useMemo(() => (values) => values[name], [name]),
    FOLLOW,
  );
  const move = useCallback(
    (event: ChangeEvent<HTMLInputElement>) =>
      moveControl(name, event.target.valueAsNumber),
    [name],
  );

  return (
    <label className="control">
      <span>{label}</span>
      <input
        type="range"
        min={minimum}
        max={1}
        step={0.01}
        value={value}
        onChange={move}
      />
    </label>
  );
};

/** The stick, the pedals and the air brake, and the check that runs them. */
export const ControlSurfaces: FC = () => {
  const isChecking = useJetSettings((state) => state.isCheckingControls);
  const checkControls = useJetSettings((state) => state.checkControls);
  const toggle = useCallback(
    () => checkControls(!isChecking),
    [checkControls, isChecking],
  );

  return (
    <section aria-labelledby="controls-title">
      <h2 id="controls-title">Control surfaces</h2>
      <button type="button" aria-pressed={isChecking} onClick={toggle}>
        {isChecking ? "Checking the controls" : "Run the control check"}
      </button>
      <Control name="pitch" label="Pitch" minimum={-1} />
      <Control name="roll" label="Roll" minimum={-1} />
      <Control name="yaw" label="Yaw" minimum={-1} />
      <Control name="airbrake" label="Air brake" minimum={0} />
    </section>
  );
};
