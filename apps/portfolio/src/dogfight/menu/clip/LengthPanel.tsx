import { type FC, useCallback } from "react";
import {
  lengthOf,
  lengthOfPart,
  LENGTHS,
  withLength,
} from "../../clips/clipEdit";
import { useClip } from "../../clips/useClip";
import { ClipChoice, ClipRow } from "./ClipChoice";
import type { EditProps } from "./editing";

/** So near to a length, it is as good as that. */
const AS_LONG_SECONDS = 0.15;

/** How long all of it is, and which kill it is about. */
export const LengthPanel: FC<EditProps> = ({ film, clips, edit }) => {
  const place = useClip((state) => state.place);
  const { parts, kills } = edit;
  const length = lengthOf(edit);
  const others = length - lengthOfPart(parts[place]!, kills);
  const setLength = useCallback(
    (seconds: number) =>
      clips.change(withLength(edit, place, seconds, film.lastSeconds)),
    [film, clips, edit, place],
  );
  const setKill = useCallback((kill: number) => clips.choose(kill), [clips]);

  return (
    <>
      <ClipRow name="Length">
        {LENGTHS.filter((seconds) => seconds > others + 1).map((seconds) => (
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
      {kills.length > 1 && (
        <ClipRow name="Kill">
          {kills.map((kill, i) => (
            <ClipChoice
              key={kill}
              value={kill}
              title="Starts again round this kill"
              isChosen={parts.some(
                (part) => kill >= part.fromSeconds && kill <= part.untilSeconds,
              )}
              onChoose={setKill}
            >
              Kill {i + 1}
            </ClipChoice>
          ))}
        </ClipRow>
      )}
    </>
  );
};
