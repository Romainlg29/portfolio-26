import { type FC, useEffect, useReducer } from "react";
import { FlightProvider } from "@aeronautic/core/react";
import { useLook } from "@/camera";
import { preloadDeck, useDeck } from "@/deck/useDeck";
import { useEngines } from "../engines";
import { useLoadout } from "../hardpoints";
import "../jet.css";
import { usePowerShown } from "../power";
import { useSensors, useWeightOnWheels } from "../sensors";
import { flight, useJetSettings } from "../settings";
import { useBlueprint } from "../useBlueprint";
import { useBuiltInTests } from "./builtInTest";
import { controlNamed, panels } from "./controls";
import { describeControl } from "./controlPose";
import { PanelKeys } from "./PanelKeys";
import { areScreensLit, useScreenPower } from "./screenPower";
import { TileKey } from "./TileKey";
import { CONTROL_LABEL } from "./useActiveControl";
import { useCockpit } from "./useCockpit";
import { wideScreenTiles } from "./paintWideScreen";

/** How often the hidden buttons are written again with the tracks they pick. */
const READ_MILLISECONDS = 5000;
const TURN_RADIANS = 0.14;
const TURNS = new Map([
  ["ArrowLeft", [TURN_RADIANS, 0]],
  ["ArrowRight", [-TURN_RADIANS, 0]],
  ["ArrowUp", [0, TURN_RADIANS]],
  ["ArrowDown", [0, -TURN_RADIANS]],
] as const);

/** The arrow keys turn the head, but for a slider, which they move. */
const useHeadKeys = (): void => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const turn = TURNS.get(event.key as "ArrowLeft");
      const target = event.target as Element | null;

      // A panel's keys have the arrows for themselves
      if (!turn || event.defaultPrevented || target?.closest?.("input")) return;

      useLook.getState().turnBy(turn[0], turn[1]);
      event.preventDefault();
    };

    addEventListener("keydown", onKeyDown);

    return () => removeEventListener("keydown", onKeyDown);
  }, []);
};

/** The name of the control under the pointer: the scene moves it there. */
const ControlLabel: FC = () => {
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

/** Reads the tracks out as they were a moment ago: they never stand still. */
const useTracksToRead = (): void => {
  const [, readAgain] = useReducer((count: number) => count + 1, 0);
  const isParked = useWeightOnWheels((state) => state.isOnWheels);

  useEffect(() => {
    // In the hangar there are none
    if (isParked) return;

    const timer = setInterval(readAgain, READ_MILLISECONDS);

    return () => clearInterval(timer);
  }, [isParked]);
};

/** Each place of the wide screen as a button, in its own order. */
const ScreenKeys: FC = () => {
  const blueprint = useBlueprint();

  // Any of these can change what the screen offers
  const page = useCockpit((state) => state.page);

  useDeck((state) => state.status);
  useDeck((state) => state.asked);
  // Who looks at the dogfight's page is likely to ask for it
  useEffect(() => {
    if (page === "dogfight") preloadDeck();
  }, [page]);
  useCockpit((state) => state.hardpoint);
  useCockpit((state) => state.mapRangeMeters);
  useCockpit((state) => state.switchedOn);
  useJetSettings();
  useLoadout();
  useSensors();
  useBuiltInTests();
  useTracksToRead();
  usePowerShown();
  useEngines((state) => state.phases);

  if (!useScreenPower(areScreensLit)) {
    return <p>The screens are dark: turn a source of power on</p>;
  }

  return (
    <section aria-label="Wide screen">
      {wideScreenTiles(blueprint).map(({ id, spoken, activate }) => (
        <TileKey key={id} id={id} spoken={spoken} onPress={activate} />
      ))}
    </section>
  );
};

/** Whether the visitor has a finger, and no wheel. */
const isTouch = (): boolean => matchMedia("(pointer: coarse)").matches;

/**
 * The cockpit for the keyboard and for screen readers: a real button for all
 * that can be pressed in the picture, where the one with the focus is lit.
 */
export const CockpitPanel: FC = () => {
  const message = useCockpit((state) => state.message);

  useHeadKeys();

  return (
    <FlightProvider flight={flight}>
      <div className="cockpit-keys">
        <h1>Cockpit</h1>
        <ScreenKeys />
        <section aria-label="Controls">
          {panels.map((panel) => (
            <PanelKeys key={panel.id} panel={panel} />
          ))}
        </section>
        <p role="status">{message}</p>
      </div>
      <ControlLabel />
      <p className="cockpit-hint">
        Everything answers. Drag to look round,{" "}
        {isTouch() ? "tap a screen" : "scroll"} to lean in.
      </p>
    </FlightProvider>
  );
};
