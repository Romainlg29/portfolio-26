import { type FC, useCallback } from "react";
import {
  describeAt,
  type Hardpoint,
  hardpoints,
  presetOf,
  presets,
  summarize,
  useLoadout,
} from "./hardpoints";
import type { Preset } from "./hardpoints/presets";
import { useLabels } from "./hardpoints/useLabels";
import { useJetSettings } from "./settings";
import { Switch } from "./Switch";

const kilograms = new Intl.NumberFormat("en", {
  style: "unit",
  unit: "kilogram",
});

const PresetButton: FC<{ preset: Preset }> = ({
  preset: { id, name, note },
}) => {
  const isLoaded = useLoadout(
    ({ assignment }) => presetOf(assignment)?.id === id,
  );
  const load = useJetSettings((state) => state.load);
  const choose = useCallback(() => load(id), [load, id]);

  return (
    <button type="button" aria-pressed={isLoaded} title={note} onClick={choose}>
      {name}
    </button>
  );
};

const HardpointRow: FC<{ hardpoint: Hardpoint }> = ({
  hardpoint: { id, name },
}) => {
  const carried = useLoadout(({ assignment }) => describeAt(assignment, id));
  const isChosen = useLabels((state) => state.choosing === id);
  const choose = useLabels((state) => state.choose);
  const open = useCallback(() => choose(id), [choose, id]);

  return (
    <li>
      <button type="button" aria-expanded={isChosen} onClick={open}>
        <span>{name}</span>
        <strong>{carried}</strong>
      </button>
    </li>
  );
};

/** What the jet weighs more for it, and whether a radar sees it. */
const Readout: FC = () => {
  const assignment = useLoadout((state) => state.assignment);
  const arePylonsFitted = useLoadout((state) => state.arePylonsFitted);
  const { massKilograms, storeCount, isStealth } = summarize(
    assignment,
    arePylonsFitted,
  );

  return (
    <p role="status" className="readout">
      <strong>{isStealth ? "Stealth" : "Seen by radar"}</strong>
      <span>
        {storeCount} carried, {kilograms.format(massKilograms)}
      </span>
    </p>
  );
};

/** What the jet carries: a preset, or each hardpoint one by one. */
export const LoadoutSettings: FC = () => {
  const areShown = useJetSettings((state) => state.areHardpointsShown);
  const toggleShown = useJetSettings((state) => state.toggleHardpoints);
  const arePylonsFitted = useLoadout((state) => state.arePylonsFitted);
  const togglePylons = useLoadout((state) => state.togglePylons);

  return (
    <section aria-labelledby="loadout-title">
      <h2 id="loadout-title">Loadout</h2>
      <Readout />
      <div className="presets">
        {presets.map((preset) => (
          <PresetButton key={preset.id} preset={preset} />
        ))}
      </div>
      <Switch label="Hardpoints" isOn={areShown} onToggle={toggleShown} />
      <Switch
        label="Wing pylons"
        isOn={arePylonsFitted}
        onToggle={togglePylons}
      />
      <ol className="hardpoint-rows">
        {hardpoints.map((hardpoint) => (
          <HardpointRow key={hardpoint.id} hardpoint={hardpoint} />
        ))}
      </ol>
    </section>
  );
};
