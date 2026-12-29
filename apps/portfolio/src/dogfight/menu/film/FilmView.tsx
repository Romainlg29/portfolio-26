import { type ChangeEvent, type FC, useCallback } from "react";
import { Picker } from "@/shell/Picker";
import { type Sky, SKIES } from "../../net/messages";
import {
  type FilmSwitch,
  toggleOption,
  useFilmOptions,
} from "../../replay/useFilmOptions";
import {
  type Sight,
  SIGHTS,
  useFlightReplay,
} from "../../replay/useFlightReplay";
import { FilmKey } from "./FilmKey";
import { SIGHT_WORDS } from "./filmWords";
import { closeSheet, useFilmPanel } from "./useFilmPanel";

const SWITCHES: readonly { option: FilmSwitch; name: string }[] = [
  { option: "hasNames", name: "Names" },
  { option: "hasNumbers", name: "Numbers" },
  { option: "hasMap", name: "Map" },
  { option: "hasPaths", name: "Flight paths" },
  { option: "isSlowAtLosses", name: "Slow motion at kills" },
];

const SKY_WORDS: ReadonlyMap<Sky | null, string> = new Map([
  [null, "As flown"],
  ["day", "Day"],
  ["night", "Night"],
  ["storm", "Storm"],
  ["nightStorm", "Night storm"],
]);

/** How many times it doubles what is seen, or halves it. */
const LENS = { least: -1, most: 2, step: 0.05 } as const;

const Switch: FC<(typeof SWITCHES)[number]> = ({ option, name }) => {
  const isOn = useFilmOptions((state) => state[option]);
  const toggle = useCallback(() => toggleOption(option), [option]);

  return (
    <label className="film-switch">
      <input type="checkbox" checked={isOn} onChange={toggle} />
      {name}
    </label>
  );
};

const SightKey: FC<{ sight: Sight }> = ({ sight }) => {
  const isChosen = useFlightReplay((state) => state.sight === sight);
  const choose = useCallback(
    () => useFlightReplay.setState({ sight }),
    [sight],
  );

  return (
    <FilmKey isChosen={isChosen} onPress={choose}>
      {SIGHT_WORDS[sight]}
    </FilmKey>
  );
};

const SkyKey: FC<{ sky: Sky | null }> = ({ sky }) => {
  const isChosen = useFlightReplay((state) => state.sky === sky);
  const choose = useCallback(() => useFlightReplay.setState({ sky }), [sky]);

  return (
    <FilmKey isChosen={isChosen} onPress={choose}>
      {SKY_WORDS.get(sky)}
    </FilmKey>
  );
};

const setLens = ({ target }: ChangeEvent<HTMLInputElement>): void =>
  useFlightReplay.setState({ lens: 2 ** target.valueAsNumber });

const Lens: FC = () => {
  const lens = useFlightReplay((state) => state.lens);

  return (
    <label className="film-lens">
      <span>
        Lens <b>{lens.toFixed(1)}x</b>
      </span>
      <input
        type="range"
        min={LENS.least}
        max={LENS.most}
        step={LENS.step}
        value={Math.log2(lens)}
        onChange={setLens}
      />
    </label>
  );
};

const SKY_CHOICES = [null, ...SKIES] as const;

/** What is shown of the flight, and in what light. */
export const FilmView: FC = () => {
  const isOpen = useFilmPanel((state) => state.sheet === "view");

  return (
    <Picker
      className="film-sheet"
      isOpen={isOpen}
      title="View"
      onClose={closeSheet}
    >
      <h2>Show</h2>
      {SWITCHES.map((shown) => (
        <Switch key={shown.option} {...shown} />
      ))}
      <Lens />
      <h2>Picture</h2>
      <div role="group" aria-label="Picture">
        {SIGHTS.map((sight) => (
          <SightKey key={sight} sight={sight} />
        ))}
      </div>
      <h2>Sky</h2>
      <div role="group" aria-label="Sky">
        {SKY_CHOICES.map((sky) => (
          <SkyKey key={sky ?? "flown"} sky={sky} />
        ))}
      </div>
    </Picker>
  );
};
