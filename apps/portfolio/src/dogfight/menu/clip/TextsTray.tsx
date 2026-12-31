import { type FC, useCallback } from "react";
import { killTexts, TITLE_ID, titleText } from "../../clips/clipTexts";
import { chooseStyle, likedLook } from "../../clips/useClipStyle";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { describeOpponent } from "../flightWords";
import { ClipKey } from "./ClipKey";
import { type EditProps, writeHere } from "./editing";

type Kind = "hasTitle" | "hasKills";

/** Something new to write, and what is written by itself. */
export const TextsTray: FC<EditProps> = ({ clips, edit }) => {
  const { texts, parts } = edit;
  const hasTitle = texts.some(({ id }) => id === TITLE_ID);
  const hasKills = texts.some(({ kill }) => kill !== null);
  const write = useCallback(() => writeHere(clips), [clips]);
  const toggle = useCallback(
    (kind: Kind) => {
      const { flight } = useFlightReplay.getState();
      const isTitle = kind === "hasTitle";
      const isOn = isTitle ? hasTitle : hasKills;
      const [first] = parts;

      if (!flight || !first) return;

      chooseStyle({ [kind]: !isOn });
      if (isOn) {
        const rest = texts.filter(({ id, kill }) =>
          isTitle ? id !== TITLE_ID : kill === null,
        );

        clips.change({ ...edit, texts: rest });

        return;
      }

      const title = describeOpponent(flight.opponent);
      const added = isTitle
        ? [titleText(first, title, likedLook())]
        : parts
            .filter(({ fromSeconds, untilSeconds }) =>
              edit.kills.some(
                (kill) => kill >= fromSeconds && kill <= untilSeconds,
              ),
            )
            .slice(0, 1)
            .flatMap((part) => killTexts(edit, part, flight, likedLook()));

      clips.change({ ...edit, texts: [...texts, ...added] });
    },
    [clips, edit, texts, parts, hasTitle, hasKills],
  );

  const toggleTitle = useCallback(() => toggle("hasTitle"), [toggle]);
  const toggleKills = useCallback(() => toggle("hasKills"), [toggle]);

  return (
    <div className="cut-line">
      <ClipKey icon="add" title="Write where the playhead is" onPress={write}>
        Add Text
      </ClipKey>
      <ClipKey title="Whom it is against" isOn={hasTitle} onPress={toggleTitle}>
        Title
      </ClipKey>
      <ClipKey title="Who shot whom down" isOn={hasKills} onPress={toggleKills}>
        Kills
      </ClipKey>
    </div>
  );
};
