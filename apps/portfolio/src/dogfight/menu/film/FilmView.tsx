import { type ChangeEvent, type FC, useCallback } from "react";
import { Picker } from "@/shell/Picker";
import type { ClipStudio } from "../../clips/ClipStudio";
import { type Sky, SKIES } from "../../net/messages";
import type { FlightReplay } from "../../replay/FlightReplay";
import {
  type FilmSwitch,
  toggleOption,
  useFilmOptions,
} from "../../replay/useFilmOptions";
import {
  type Sight,
  SIGHTS,
  type Speed,
  SPEEDS,
  useFlightReplay,
} from "../../replay/useFlightReplay";
import { FilmActs } from "./FilmActs";
import { FilmKey } from "./FilmKey";
import { SIGHT_WORDS } from "./filmWords";
import { closeSheet, toggleSheet, useFilmPanel } from "./useFilmPanel";

const SWITCHES: readonly { option: FilmSwitch; name: string }[] = [
  { option: "hasNames", name: "Names" },
  { option: "hasNumbers", name: "Numbers" },
  { option: "hasMap", name: "Map" },
  { option: "hasGraph", name: "Graph" },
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
        Zoom <b>{lens.toFixed(1)}x</b>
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

type FilmProps = { film: FlightReplay };

const SpeedKey: FC<FilmProps & { speed: Speed }> = ({ film, speed }) => {
  const isChosen = useFlightReplay((state) => state.speed === speed);
  const choose = useCallback(() => film.setSpeed(speed), [film, speed]);

  return (
    <FilmKey
      title={`${speed} times as fast`}
      isChosen={isChosen}
      onPress={choose}
    >
      {speed}×
    </FilmKey>
  );
};

const FrameKeys: FC<FilmProps> = ({ film }) => {
  const stepBack = useCallback(() => film.step(-1), [film]);
  const stepOn = useCallback(() => film.step(1), [film]);

  return (
    <div className="film-row">
      <span>Frame by frame</span>
      <FilmKey icon="frameBack" title="One frame back" onPress={stepBack} />
      <FilmKey icon="frameOn" title="One frame on" onPress={stepOn} />
    </div>
  );
};

const showKeys = (): void => toggleSheet("keys");

/** All that is wanted now and then: what is made of the flight, its pace and its look. */
export const FilmView: FC<FilmProps & { clips: ClipStudio }> = ({
  film,
  clips,
}) => {
  const isOpen = useFilmPanel((state) => state.sheet === "view");

  return (
    <Picker
      className="film-sheet"
      isOpen={isOpen}
      title="More"
      onClose={closeSheet}
    >
      <FilmActs film={film} clips={clips} />
      <h2>Speed</h2>
      <div className="film-group">
        <div role="group" aria-label="Speed" className="film-segments">
          {SPEEDS.map((speed) => (
            <SpeedKey key={speed} film={film} speed={speed} />
          ))}
        </div>
        <FrameKeys film={film} />
      </div>
      <h2>Show</h2>
      <div className="film-group">
        {SWITCHES.map((shown) => (
          <Switch key={shown.option} {...shown} />
        ))}
        <Lens />
      </div>
      <h2>Picture</h2>
      <div role="group" aria-label="Picture" className="film-segments">
        {SIGHTS.map((sight) => (
          <SightKey key={sight} sight={sight} />
        ))}
      </div>
      <h2>Sky</h2>
      <div role="group" aria-label="Sky" className="film-segments">
        {SKY_CHOICES.map((sky) => (
          <SkyKey key={sky ?? "flown"} sky={sky} />
        ))}
      </div>
      <div className="film-only-mouse">
        <FilmKey title="Keyboard shortcuts" shortcut="?" onPress={showKeys}>
          Keyboard shortcuts
        </FilmKey>
      </div>
    </Picker>
  );
};
