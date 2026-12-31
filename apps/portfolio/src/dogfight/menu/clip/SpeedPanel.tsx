import { type FC, useCallback } from "react";
import { type ClipSpeed, SPEEDS } from "../../clips/clipEdit";
import { useClip } from "../../clips/useClip";
import { ClipChoice, ClipRow } from "./ClipChoice";
import { changePart, type EditProps } from "./editing";

export const SPEED_WORDS: ReadonlyMap<ClipSpeed, string> = new Map<
  ClipSpeed,
  string
>([
  ["kills", "Slow at the kill"],
  [0.25, "0.25×"],
  [0.5, "0.5×"],
  [1, "1×"],
  [2, "2×"],
]);

/** How fast the part that is seen goes by. */
export const SpeedPanel: FC<EditProps> = ({ clips, edit }) => {
  const place = useClip((state) => state.place);
  const choose = useCallback(
    (speed: ClipSpeed) => changePart(clips, { speed }),
    [clips],
  );

  return (
    <ClipRow name="Speed">
      {SPEEDS.map((speed) => (
        <ClipChoice
          key={speed}
          value={speed}
          isChosen={edit.parts[place]!.speed === speed}
          onChoose={choose}
        >
          {SPEED_WORDS.get(speed)}
        </ClipChoice>
      ))}
    </ClipRow>
  );
};
