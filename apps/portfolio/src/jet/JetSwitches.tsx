import { type FC, useCallback } from "react";
import { type Loadout, loadouts } from "./loadouts";
import { type LightSwitch, useJetSettings } from "./settings";

const Switch: FC<{ label: string; isOn: boolean; onToggle: () => void }> = ({
  label,
  isOn,
  onToggle,
}) => (
  <label className="switch">
    <span>{label}</span>
    <input
      type="checkbox"
      role="switch"
      aria-checked={isOn}
      checked={isOn}
      onChange={onToggle}
    />
  </label>
);

/** What opens. The gear is shown, and stays down: the jet stands on it. */
export const DoorSwitches: FC = () => {
  const isCanopyOpen = useJetSettings((state) => state.isCanopyOpen);
  const isBayOpen = useJetSettings((state) => state.isBayOpen);
  const toggleCanopy = useJetSettings((state) => state.toggleCanopy);
  const toggleBay = useJetSettings((state) => state.toggleBay);

  return (
    <section aria-labelledby="doors-title">
      <h2 id="doors-title">Doors and gear</h2>
      <Switch label="Canopy" isOn={isCanopyOpen} onToggle={toggleCanopy} />
      <Switch label="Weapon bay" isOn={isBayOpen} onToggle={toggleBay} />
      <p>
        The landing gear is down and locked, as long as the jet stands on it.
      </p>
    </section>
  );
};

const LoadoutOption: FC<{ loadout: Loadout }> = ({ loadout }) => {
  const { id, name, note } = loadout;
  const isLoaded = useJetSettings((state) => state.loadout === id);
  const load = useJetSettings((state) => state.load);
  const choose = useCallback(() => load(id), [load, id]);

  return (
    <label className="option">
      <input type="radio" name="loadout" checked={isLoaded} onChange={choose} />
      <span>
        {name} <small>{note}</small>
      </span>
    </label>
  );
};

/** What the weapon bay carries. */
export const LoadoutChoice: FC = () => (
  <section>
    <fieldset>
      <legend>Loadout</legend>
      {loadouts.map((loadout) => (
        <LoadoutOption key={loadout.id} loadout={loadout} />
      ))}
    </fieldset>
  </section>
);

const LightSwitchRow: FC<{ light: LightSwitch; label: string }> = ({
  light,
  label,
}) => {
  const isOn = useJetSettings((state) => state.lights[light]);
  const toggleLight = useJetSettings((state) => state.toggleLight);
  const toggle = useCallback(() => toggleLight(light), [toggleLight, light]);

  return <Switch label={label} isOn={isOn} onToggle={toggle} />;
};

/** The jet's own lights. */
export const LightSwitches: FC = () => (
  <section aria-labelledby="lights-title">
    <h2 id="lights-title">Lights</h2>
    <LightSwitchRow light="navigation" label="Position lights" />
    <LightSwitchRow light="anticollision" label="Beacons" />
    <LightSwitchRow light="landing" label="Landing and taxi" />
  </section>
);
