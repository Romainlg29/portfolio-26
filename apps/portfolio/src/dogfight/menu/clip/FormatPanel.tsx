import { type FC, useCallback } from "react";
import {
  type ClipShape,
  shapeFor,
  SHAPES,
  windowSize,
} from "../../clips/clipPicture";
import { chooseStyle, useClipStyle } from "../../clips/useClipStyle";
import { ClipChoice, ClipRow } from "./ClipRow";

const SHAPE_WORDS: Readonly<Record<ClipShape, string>> = {
  wide: "Wide",
  tall: "Tall",
  square: "Square",
};

const SOUNDS = [
  { isOn: true, word: "On" },
  { isOn: false, word: "Off" },
];

/** What kind of a video it is. */
export const FormatPanel: FC = () => {
  const chosen = useClipStyle((state) => state.shape);
  const hasSound = useClipStyle((state) => state.hasSound);
  const shape = chosen ?? shapeFor(windowSize());
  const setShape = useCallback(
    (wanted: ClipShape) => chooseStyle({ shape: wanted }),
    [],
  );
  const setSound = useCallback(
    (isOn: boolean) => chooseStyle({ hasSound: isOn }),
    [],
  );

  return (
    <>
      <ClipRow name="Shape">
        {SHAPES.map((one) => (
          <ClipChoice
            key={one}
            value={one}
            isChosen={shape === one}
            onChoose={setShape}
          >
            {SHAPE_WORDS[one]}
          </ClipChoice>
        ))}
      </ClipRow>
      <ClipRow name="Sound">
        {SOUNDS.map(({ isOn, word }) => (
          <ClipChoice
            key={word}
            value={isOn}
            isChosen={hasSound === isOn}
            onChoose={setSound}
          >
            {word}
          </ClipChoice>
        ))}
      </ClipRow>
    </>
  );
};
