import { FlightProvider, useFlight } from "@aeronautic/core/react";
import {
  type ChangeEvent,
  type FC,
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import { isReheatLit, onEngineReadings, useEngines } from "../engines";
import "../jet.css";
import { usePower, usePowerShown } from "../power";
import { flight, useJetSettings } from "../settings";
import {
  type Control,
  type Group,
  groups,
  type Slider,
  ways,
} from "./benchControls";
import { focusControl, type GroupId, leaveControl, useBench } from "./useBench";

const FOLLOW = { maximumHertz: 10 };

/** Marks a control on the screen while its twin on the page has the focus. */
const useMark = (group: GroupId | null, id: string) =>
  useMemo(
    () => ({
      onFocus: () => focusControl(group ?? useBench.getState().group, id),
      onBlur: leaveControl,
    }),
    [group, id],
  );

const PressKey: FC<{ group: GroupId | null; control: Control }> = ({
  group,
  control: { id, spoken, activate },
}) => (
  <button type="button" onClick={activate} {...useMark(group, id)}>
    {spoken}
  </button>
);

const SlideKey: FC<{ group: GroupId; slider: Slider }> = ({
  group,
  slider: { id, label, minimum, maximum, step, read, write, describe },
}) => {
  const value = useFlight(read, FOLLOW);
  const move = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => write(event.target.valueAsNumber),
    [write],
  );

  return (
    <input
      type="range"
      aria-label={label}
      aria-valuetext={describe(value)}
      min={minimum}
      max={maximum}
      step={step}
      value={value}
      onChange={move}
      {...useMark(group, id)}
    />
  );
};

const GroupKeys: FC<{ group: Group }> = ({
  group: { id, name, controls, sliders, reading },
}) => (
  <section aria-label={name.toLowerCase()}>
    {controls().map((control) => (
      <PressKey key={control.id} group={id} control={control} />
    ))}
    {sliders.map((slider) => (
      <SlideKey key={slider.id} group={id} slider={slider} />
    ))}
    {reading && (
      <p>
        {reading.name}, {reading.read().toLowerCase()}
      </p>
    )}
  </section>
);

/**
 * The test bench for the keyboard and for screen readers: a real button or
 * slider for all that is on the screen, where the one with the focus is marked.
 */
export const BenchKeys: FC = () => {
  const phase = useEngines((state) => state.phase);
  const message = usePower((state) => state.message);

  // Any of these can change what a button says
  useJetSettings();
  usePowerShown();
  useEngines((state) => state.phases);
  useSyncExternalStore(onEngineReadings, isReheatLit, isReheatLit);
  useEffect(() => leaveControl, []);

  return (
    <FlightProvider flight={flight}>
      <div className="bench-keys">
        <h1>Test bench</h1>
        {groups.map((group) => (
          <GroupKeys key={group.id} group={group} />
        ))}
        <nav aria-label="From the bench">
          {ways.map((way) => (
            <PressKey key={way.id} group={null} control={way} />
          ))}
        </nav>
        <p role="status">
          Engines {phase}. {message}
        </p>
      </div>
    </FlightProvider>
  );
};
