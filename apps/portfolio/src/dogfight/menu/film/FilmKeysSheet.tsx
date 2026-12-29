import type { FC } from "react";
import { Picker } from "@/shell/Picker";
import { closeSheet, useFilmPanel } from "./useFilmPanel";

const KEYS: readonly (readonly [string, string])[] = [
  ["Space", "Play or pause"],
  ["← →", "5 seconds back or on"],
  ["Shift ← →", "Previous or next event"],
  [", .", "One frame back or on"],
  ["↓ ↑", "Slower or faster"],
  ["1 to 8", "Follow a jet"],
  ["M", "Follow a missile, then the next"],
  ["C", "Next camera"],
  ["0", "Director"],
  ["W A S D", "Turn the camera, or fly the free one"],
  ["Q E", "Free camera down or up, faster with shift"],
  ["+ −", "Nearer or farther"],
  ["I O L", "Start of the loop, its end, loop on or off"],
  ["N G T", "Names, map, flight paths"],
  ["V", "What is shown, and how"],
  ["P", "Save a picture"],
  ["H", "Hide all but the picture"],
  ["Esc", "Close"],
];

/** All that the keyboard can do in a replay. */
export const FilmKeysSheet: FC = () => {
  const isOpen = useFilmPanel((state) => state.sheet === "keys");

  return (
    <Picker
      className="film-sheet"
      isOpen={isOpen}
      title="Keyboard"
      onClose={closeSheet}
    >
      <dl className="film-shortcuts">
        {KEYS.map(([keys, does]) => (
          <div key={keys}>
            <dt>{keys}</dt>
            <dd>{does}</dd>
          </div>
        ))}
      </dl>
    </Picker>
  );
};
