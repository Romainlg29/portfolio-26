import { type FC, useEffect } from "react";
import { FlightProvider } from "@aeronautic/core/react";
import { useLook } from "@/camera";
import { useLoadout } from "../hardpoints";
import "../jet.css";
import { flight, useJetSettings } from "../settings";
import { useBlueprint } from "../useBlueprint";
import { ControlKeys } from "./ControlKeys";
import { controls, controlNamed } from "./controls";
import { describeControl } from "./controlPose";
import { TileKey } from "./TileKey";
import { CONTROL_LABEL } from "./useActiveControl";
import { useCockpit } from "./useCockpit";
import { wideScreenTiles } from "./paintWideScreen";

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

      if (!turn || target?.closest?.("input")) return;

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
    </p>
  );
};

/** Each place of the wide screen as a button, in its own order. */
const ScreenKeys: FC = () => {
  const blueprint = useBlueprint();

  // Any of these can change what the screen offers
  useCockpit((state) => state.page);
  useCockpit((state) => state.hardpoint);
  useCockpit((state) => state.mapRangeMeters);
  useCockpit((state) => state.areRingsShown);
  useJetSettings();
  useLoadout();

  return (
    <section aria-label="Wide screen">
      {wideScreenTiles(blueprint).map(({ id, spoken, activate }) => (
        <TileKey key={id} id={id} spoken={spoken} onPress={activate} />
      ))}
    </section>
  );
};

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
          {controls.map((control) => (
            <ControlKeys key={control.id} control={control} />
          ))}
        </section>
        <p role="status">{message}</p>
      </div>
      <ControlLabel />
      <p className="cockpit-hint">
        Everything answers. Drag to look round, scroll to lean in.
      </p>
    </FlightProvider>
  );
};
