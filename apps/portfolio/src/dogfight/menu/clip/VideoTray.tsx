import { type FC, useCallback, useMemo } from "react";
import {
  canRepeat,
  canSplit,
  lengthOf,
  lengthOfPart,
  LENGTHS,
  withLength,
} from "../../clips/clipEdit";
import { useClip } from "../../clips/useClip";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { ClipKey } from "./ClipKey";
import { ClipMenu, type MenuGroup } from "./ClipMenu";
import {
  type EditProps,
  removeSelected,
  repeatPart,
  splitHere,
} from "./editing";

/** So near to a length, it is as good as that. */
const AS_LONG_SECONDS = 0.15;

/** How long all of it is, and which kill it is about. */
const Length: FC<EditProps> = ({ film, clips, edit }) => {
  const place = useClip((state) => state.place);
  const { parts, kills } = edit;
  const length = lengthOf(edit);
  const groups = useMemo<readonly MenuGroup[]>(() => {
    const others = length - lengthOfPart(parts[place]!, kills);

    return [
      {
        name: "Length",
        items: LENGTHS.filter((seconds) => seconds > others + 1).map(
          (seconds) => ({
            key: seconds,
            words: `${seconds} seconds`,
            isChosen: Math.abs(length - seconds) < AS_LONG_SECONDS,
            onChoose: () =>
              clips.change(withLength(edit, place, seconds, film.lastSeconds)),
          }),
        ),
      },
      {
        name: "Start again round",
        items: (kills.length > 1 ? kills : []).map((kill, i) => ({
          key: kill,
          words: `Kill ${i + 1}`,
          isChosen: parts.some(
            (part) => kill >= part.fromSeconds && kill <= part.untilSeconds,
          ),
          onChoose: () => clips.choose(kill),
        })),
      },
    ];
  }, [film, clips, edit, parts, kills, place, length]);

  return (
    <ClipMenu name="Length of the clip" groups={groups}>
      {length.toFixed(1)} s
    </ClipMenu>
  );
};

/** What can be done with the part under the playhead, and with all of the clip. */
export const VideoTray: FC<EditProps> = (props) => {
  const { film, clips, edit } = props;
  const place = useClip((state) => state.place);
  const seconds = useFlightReplay((state) => state.seconds);
  const split = useCallback(() => splitHere(clips, film), [clips, film]);
  const repeat = useCallback(() => repeatPart(clips), [clips]);
  const remove = useCallback(() => removeSelected(clips), [clips]);

  return (
    <div className="cut-line">
      <ClipKey
        icon="split"
        title="Cut here (S)"
        isDisabled={!canSplit(edit, { place, seconds })}
        onPress={split}
      >
        Split
      </ClipKey>
      <ClipKey
        icon="again"
        title="Show this part once more, from another camera"
        isDisabled={!canRepeat(edit, place)}
        onPress={repeat}
      >
        Replay
      </ClipKey>
      <ClipKey
        icon="remove"
        title="Delete this part (Backspace)"
        isDisabled={edit.parts.length < 2}
        onPress={remove}
      />
      <Length {...props} />
    </div>
  );
};
