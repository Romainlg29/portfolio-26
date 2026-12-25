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

/** Its place in the Tab order: a panel's keys share one. */
type KeyProps = { control: Control; tabIndex: 0 | -1 };

const FOLLOW = { maximumHertz: 10 };

/** Lights a control in the picture while its key has the focus. */
const useFocusLight = (id: Control["id"]) =>
  useMemo(
    () => ({
      "data-control": id,
      onFocus: () => useCockpit.setState({ active: id, sought: id }),
      onBlur: () => useCockpit.setState({ active: null, sought: null }),
    }),
    [id],
  );

/** A key that is kept down presses once: twice would eject. */
const pressOnce = (event: KeyboardEvent<HTMLButtonElement>): void => {
  if (event.repeat) event.preventDefault();
};

const PressKey: FC<KeyProps> = ({ control, tabIndex }) => {
  const { id, label } = control;
  const isSet = useCockpit((state) => state.switchedOn.has(id));
  const isCanopyOpen = useJetSettings((state) => state.isCanopyOpen);
  const onPress = useCallback(() => press(id), [id]);

  return (
    <button
      type="button"
      tabIndex={tabIndex}
      aria-pressed={id === "canopy" ? isCanopyOpen : isSet}
      onClick={onPress}
      onKeyDown={pressOnce}
      {...useFocusLight(id)}
    >
      {label} {describeControl(control)}
    </button>
  );
};

const KnobKey: FC<KeyProps> = ({ control, tabIndex }) => {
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
      tabIndex={tabIndex}
      aria-label={label}
      aria-valuetext={describeControl(control)}
      min={0}
      max={1}
      step={0.05}
      value={share}
      onChange={move}
      {...useFocusLight(id)}
    />
  );
};

const ThrottleKey: FC<KeyProps> = ({ control, tabIndex }) => {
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
      tabIndex={tabIndex}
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
const StickKey: FC<KeyProps & { way: "roll" | "pitch" }> = ({
  control,
  tabIndex,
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
  const { onBlur, ...light } = useFocusLight(control.id);
  const leave = useCallback(() => {
    onBlur();
    letGo();
  }, [onBlur]);

  return (
    <input
      type="range"
      tabIndex={tabIndex}
      aria-label={`${control.label}, ${way}`}
      min={-1}
      max={1}
      step={0.1}
      value={value}
      onChange={move}
      {...light}
      onBlur={leave}
    />
  );
};

/** A control of the cockpit, as the button or the slider it is. */
export const ControlKeys: FC<KeyProps> = (props) => {
  const { kind } = props.control;

  if (kind === "knob") return <KnobKey {...props} />;
  if (kind === "throttle") return <ThrottleKey {...props} />;
  if (kind === "stick") {
    return (
      <>
        <StickKey {...props} way="pitch" />
        <StickKey {...props} way="roll" />
      </>
    );
  }

  return <PressKey {...props} />;
};
