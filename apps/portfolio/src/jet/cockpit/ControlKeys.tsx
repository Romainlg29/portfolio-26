import { useFlight } from "@aeronautic/core/react";
import {
  type ChangeEvent,
  type FC,
  type KeyboardEvent,
  useCallback,
  useMemo,
} from "react";
import { MAXIMUM_THROTTLE } from "../engines";
import { useJetSettings } from "../settings";
import { hold, letGo, press, turnTo } from "./actions";
import type { Control } from "./controls";
import { describeControl } from "./controlPose";
import { useCockpit } from "./useCockpit";

const FOLLOW = { hz: 10 };

/** Lights a control in the picture while its button has the focus. */
const useFocusLight = (id: Control["id"]) =>
  useMemo(
    () => ({
      onFocus: () => useCockpit.setState({ active: id, sought: id }),
      onBlur: () => useCockpit.setState({ active: null, sought: null }),
    }),
    [id],
  );

/** A key that is kept down presses once: twice would eject. */
const pressOnce = (event: KeyboardEvent<HTMLButtonElement>): void => {
  if (event.repeat) event.preventDefault();
};

const PressKey: FC<{ control: Control }> = ({ control }) => {
  const { id, label } = control;
  const isSet = useCockpit((state) => state.switchedOn.has(id));
  const isCanopyOpen = useJetSettings((state) => state.isCanopyOpen);
  const onPress = useCallback(() => press(id), [id]);

  return (
    <button
      type="button"
      aria-pressed={id === "canopy" ? isCanopyOpen : isSet}
      onClick={onPress}
      onKeyDown={pressOnce}
      {...useFocusLight(id)}
    >
      {label} {describeControl(control)}
    </button>
  );
};

const KnobKey: FC<{ control: Control }> = ({ control }) => {
  const { id, label } = control;
  const share = useCockpit(({ knobs }) => knobs[id] ?? 0);
  const move = useCallback(
    (event: ChangeEvent<HTMLInputElement>) =>
      turnTo(control, event.target.valueAsNumber),
    [control],
  );

  return (
    <input
      type="range"
      aria-label={label}
      min={0}
      max={1}
      step={0.05}
      value={share}
      onChange={move}
      {...useFocusLight(id)}
    />
  );
};

const ThrottleKey: FC<{ control: Control }> = ({ control }) => {
  const throttle = useFlight(
    useCallback((values) => values.throttle, []),
    FOLLOW,
  );
  const move = useCallback(
    (event: ChangeEvent<HTMLInputElement>) =>
      turnTo(control, event.target.valueAsNumber),
    [control],
  );

  return (
    <input
      type="range"
      aria-label={control.label}
      min={0}
      max={MAXIMUM_THROTTLE}
      step={0.05}
      value={throttle}
      onChange={move}
      {...useFocusLight(control.id)}
    />
  );
};

/** One way of the stick, which goes back to neutral when it is left. */
const StickKey: FC<{ control: Control; way: "roll" | "pitch" }> = ({
  control,
  way,
}) => {
  const value = useFlight(
    useCallback((values) => values[way], [way]),
    FOLLOW,
  );
  const move = useCallback(
    (event: ChangeEvent<HTMLInputElement>) =>
      hold({ [way]: event.target.valueAsNumber }),
    [way],
  );
  const { onFocus, onBlur } = useFocusLight(control.id);
  const leave = useCallback(() => {
    onBlur();
    letGo();
  }, [onBlur]);

  return (
    <input
      type="range"
      aria-label={`${control.label}, ${way}`}
      min={-1}
      max={1}
      step={0.1}
      value={value}
      onChange={move}
      onFocus={onFocus}
      onBlur={leave}
    />
  );
};

/** A control of the cockpit, as the button or the slider it is. */
export const ControlKeys: FC<{ control: Control }> = ({ control }) => {
  if (control.kind === "knob") return <KnobKey control={control} />;
  if (control.kind === "throttle") return <ThrottleKey control={control} />;
  if (control.kind === "stick") {
    return (
      <>
        <StickKey control={control} way="pitch" />
        <StickKey control={control} way="roll" />
      </>
    );
  }

  return <PressKey control={control} />;
};
