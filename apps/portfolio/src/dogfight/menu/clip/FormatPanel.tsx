import { type FC, useCallback } from "react";
import type { ClipFormat } from "../../clips/clipEdit";
import { type ClipShape, SHAPES } from "../../clips/clipPicture";
import { chooseStyle } from "../../clips/useClipStyle";
import { ClipChoice, ClipRow } from "./ClipChoice";
import type { EditProps } from "./editing";

const SHAPE_WORDS: Readonly<Record<ClipShape, string>> = {
  wide: "16:9",
  tall: "9:16",
  square: "1:1",
};

const FINENESS = [
  { isFine: false, word: "720p" },
  { isFine: true, word: "1080p" },
];

/** What kind of a video it is. The next one is alike. */
export const FormatPanel: FC<EditProps> = ({ clips, edit }) => {
  const { format } = edit;
  const { shape, isFine, hasSound, hasAddress } = format;
  const change = useCallback(
    (changes: Partial<ClipFormat>) => {
      chooseStyle(changes);
      clips.change({ ...edit, format: { ...format, ...changes } });
    },
    [clips, edit, format],
  );
  const setShape = useCallback(
    (wanted: ClipShape) => change({ shape: wanted }),
    [change],
  );
  const setFine = useCallback(
    (wanted: boolean) => change({ isFine: wanted }),
    [change],
  );
  const toggle = useCallback(
    (name: "hasSound" | "hasAddress") => change({ [name]: !format[name] }),
    [change, format],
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
            <i className="cut-shape" data-shape={one} />
            {SHAPE_WORDS[one]}
          </ClipChoice>
        ))}
      </ClipRow>
      <ClipRow name="Quality">
        {FINENESS.map((one) => (
          <ClipChoice
            key={one.word}
            value={one.isFine}
            isChosen={isFine === one.isFine}
            onChoose={setFine}
          >
            {one.word}
          </ClipChoice>
        ))}
        <ClipChoice value="hasSound" isChosen={hasSound} onChoose={toggle}>
          Sound
        </ClipChoice>
        <ClipChoice value="hasAddress" isChosen={hasAddress} onChoose={toggle}>
          Website
        </ClipChoice>
      </ClipRow>
    </>
  );
};
