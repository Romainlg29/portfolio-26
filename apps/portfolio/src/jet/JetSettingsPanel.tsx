import { FlightProvider } from "@aeronautic/core/react";
import type { FC } from "react";
import { Callouts } from "./Callouts";
import { ControlSurfaces } from "./ControlSurfaces";
import { DoorSwitches, LightSwitches, LoadoutChoice } from "./JetSwitches";
import { flight } from "./settings";
import { SideChoice } from "./SideChoice";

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

/** The jet's settings, over the empty third of its station. */
export const JetSettingsPanel: FC = () => (
  <FlightProvider flight={flight}>
    <Callouts />
    <aside className="panel" aria-label="Jet settings">
      <h1>Jet settings</h1>
      <SideChoice />
      <ControlSurfaces />
      <DoorSwitches />
      <LoadoutChoice />
      <LightSwitches />
      <Simulator />
      <a className="panel-link" href="/cockpit">
        Sit in the cockpit
      </a>
    </aside>
  </FlightProvider>
);
