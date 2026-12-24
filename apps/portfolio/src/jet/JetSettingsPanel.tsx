import { FlightProvider } from "@aeronautic/core/react";
import type { FC } from "react";
import { ControlSurfaces } from "./ControlSurfaces";
import { HardpointLabels } from "./HardpointLabels";
import "./jet.css";
import { DoorSwitches, LightSwitches } from "./JetSwitches";
import { LoadoutSettings } from "./LoadoutSettings";
import { flight, useJetSettings } from "./settings";
import { SideChoice } from "./SideChoice";
import { StoreChoice } from "./StoreChoice";

/** The simulator's place, for when there is one. */
const Simulator: FC = () => (
  <section aria-labelledby="simulator-title">
    <h2 id="simulator-title">Simulator</h2>
    <button type="button" disabled>
      Dogfight, 1 against 1 <small>Locked</small>
    </button>
    <p>Not built yet.</p>
  </section>
);

/** The hardpoints' names, while they are asked for. */
const Hardpoints: FC = () =>
  useJetSettings((state) => state.areHardpointsShown) ? (
    <HardpointLabels />
  ) : null;

/** The jet's settings, over the empty third of its station. */
export const JetSettingsPanel: FC = () => (
  <FlightProvider flight={flight}>
    <Hardpoints />
    <aside className="panel" aria-label="Jet settings">
      <h1>Jet settings</h1>
      <SideChoice />
      <LoadoutSettings />
      <ControlSurfaces />
      <DoorSwitches />
      <LightSwitches />
      <Simulator />
      <a className="panel-link" href="/cockpit">
        Sit in the cockpit
      </a>
    </aside>
    <StoreChoice />
  </FlightProvider>
);
