import { type FC, useCallback } from "react";
import type { ClipFormat } from "../../clips/clipEdit";
import { type ClipShape, SHAPES } from "../../clips/clipPicture";
import { chooseStyle } from "../../clips/useClipStyle";
import { ClipKey } from "./ClipKey";
import type { EditProps } from "./editing";
import { type Choice, Segments } from "./Segments";

const SHAPE_WORDS: Readonly<Record<ClipShape, string>> = {
  wide: "16:9",
  tall: "9:16",
  square: "1:1",
};

const SHAPE_CHOICES: readonly Choice<ClipShape>[] = SHAPES.map((shape) => ({
  value: shape,
  words: (
    <>
      <i className="cut-shape" data-shape={shape} />
      {SHAPE_WORDS[shape]}
    </>
  ),
}));

const FINENESS: readonly Choice<boolean>[] = [
  { value: false, words: "720p" },
  { value: true, words: "1080p" },
];

/** What kind of a video it is. The next one is alike. */
export const FormatTray: FC<EditProps> = ({ clips, edit }) => {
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
  const toggleSound = useCallback(
    () => change({ hasSound: !hasSound }),
    [change, hasSound],
  );
  const toggleAddress = useCallback(
    () => change({ hasAddress: !hasAddress }),
    [change, hasAddress],
  );

  return (
    <>
      <div className="cut-line">
        <Segments
          name="Shape"
          choices={SHAPE_CHOICES}
          chosen={shape}
          onChoose={setShape}
        />
      </div>
      <div className="cut-line">
        <Segments
          name="Quality"
          choices={FINENESS}
          chosen={isFine}
          onChoose={setFine}
        />
        <ClipKey
          icon={hasSound ? "sound" : "silent"}
          title="Sound"
          isOn={hasSound}
          onPress={toggleSound}
        />
        <ClipKey
          icon="address"
          title="The address of the game, below"
          isOn={hasAddress}
          onPress={toggleAddress}
        />
      </div>
    </>
  );
};
