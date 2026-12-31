import { type FC, useCallback } from "react";
import {
  LENGTHS,
  lengthOf,
  type Motion,
  MOTIONS,
  withLength,
} from "../../clips/clipEdit";
import { useClipStyle } from "../../clips/useClipStyle";
import { ClipChoice, ClipRow } from "./ClipRow";
import { changeMotion, type EditProps, playAnew } from "./editing";

const MOTION_WORDS: Readonly<Record<Motion, string>> = {
  none: "Off",
  kills: "At the kill",
  all: "All of it",
};

/** So near to a length, it is as good as that. */
const AS_LONG_SECONDS = 0.15;

/** How long it is, how slow, and which kill it is about. */
export const LengthPanel: FC<EditProps> = ({ film, clips, edit }) => {
  const motion = useClipStyle((state) => state.motion);
  const { fromSeconds, untilSeconds, kills } = edit;
  const length = lengthOf(edit, motion);
  const setLength = useCallback(
    (seconds: number) => {
      clips.change(withLength(edit, motion, seconds, film.lastSeconds));
      playAnew(film);
    },
    [film, clips, edit, motion],
  );
  const setMotion = useCallback(
    (wanted: Motion) => changeMotion({ film, clips, edit }, wanted),
    [film, clips, edit],
  );
  const setKill = useCallback((kill: number) => clips.choose(kill), [clips]);

  return (
    <>
      <ClipRow name="Length">
        {LENGTHS.map((seconds) => (
          <ClipChoice
            key={seconds}
            value={seconds}
            isChosen={Math.abs(length - seconds) < AS_LONG_SECONDS}
            onChoose={setLength}
          >
            {seconds} s
          </ClipChoice>
        ))}
      </ClipRow>
      <ClipRow name="Slow motion">
        {MOTIONS.map((one) => (
          <ClipChoice
            key={one}
            value={one}
            isChosen={one === motion}
            onChoose={setMotion}
          >
            {MOTION_WORDS[one]}
          </ClipChoice>
        ))}
      </ClipRow>
      {kills.length > 1 && (
        <ClipRow name="Kill">
          {kills.map((kill, i) => (
            <ClipChoice
              key={kill}
              value={kill}
              isChosen={kill >= fromSeconds && kill <= untilSeconds}
              onChoose={setKill}
            >
              {i + 1}
            </ClipChoice>
          ))}
        </ClipRow>
      )}
    </>
  );
};
