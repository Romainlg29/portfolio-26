import {
  type ChangeEvent,
  type CSSProperties,
  type FC,
  useCallback,
  useMemo,
} from "react";
import {
  type ClipText,
  COLORS,
  ENTRANCES,
  FACES,
  spanOf,
  type TextColor,
  type TextEntrance,
  type TextFace,
} from "../../clips/clipTexts";
import { useClip } from "../../clips/useClip";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { keepFocus } from "../keepFocus";
import { ClipChoice, ClipRow } from "./ClipChoice";
import { changeText, type EditProps } from "./editing";
import { useEditor } from "./useEditor";

const TEXT_LETTERS = 60;

const FACE_WORDS: Readonly<Record<TextFace, string>> = {
  clean: "Clean",
  loud: "Bold",
  outline: "Outline",
  plate: "Label",
  hud: "HUD",
};

const ENTRANCE_WORDS: Readonly<Record<TextEntrance, string>> = {
  none: "Still",
  fade: "Fade",
  rise: "Rise",
  pop: "Pop",
  type: "Typing",
};

const COLOR_WORDS: ReadonlyMap<TextColor, string> = new Map([
  ["#ffffff", "White"],
  ["#ffd60a", "Yellow"],
  ["#ff5230", "Red"],
  ["#9dffb0", "Green"],
  ["#6cc7ff", "Blue"],
  ["#0b0d10", "Black"],
]);

type LooksProps = Pick<EditProps, "clips"> & { text: ClipText };

const Color: FC<{
  color: TextColor;
  isChosen: boolean;
  onChoose: (color: TextColor) => void;
}> = ({ color, isChosen, onChoose }) => {
  const style = useMemo<CSSProperties>(() => ({ background: color }), [color]);
  const choose = useCallback(() => onChoose(color), [color, onChoose]);

  return (
    <button
      type="button"
      className="cut-color"
      style={style}
      aria-label={COLOR_WORDS.get(color)}
      aria-pressed={isChosen}
      onMouseDown={keepFocus}
      onClick={choose}
    />
  );
};

/** How they come in. The one that is chosen is played. */
const Entrances: FC<LooksProps> = ({ clips, text }) => {
  const { id } = text;
  const setEntrance = useCallback(
    (entrance: TextEntrance) => {
      const { edit } = useClip.getState();
      const span = edit && spanOf(edit, text);

      changeText(clips, id, { entrance });
      if (!span) return;

      // It is only seen as it comes
      clips.preview.goTo(span.from);
      useFlightReplay.setState({ isPlaying: true });
    },
    [clips, id, text],
  );

  return ENTRANCES.map((entrance) => (
    <ClipChoice
      key={entrance}
      value={entrance}
      isChosen={text.entrance === entrance}
      onChoose={setEntrance}
    >
      {ENTRANCE_WORDS[entrance]}
    </ClipChoice>
  ));
};

/** How they are written, in what colour, and how they come in. */
const Looks: FC<LooksProps> = ({ clips, text }) => {
  const { id } = text;
  const setFace = useCallback(
    (face: TextFace) => changeText(clips, id, { face }),
    [clips, id],
  );
  const setColor = useCallback(
    (color: TextColor) => changeText(clips, id, { color }),
    [clips, id],
  );
  return (
    <>
      <ClipRow name="Style">
        {FACES.map((face) => (
          <ClipChoice
            key={face}
            value={face}
            isChosen={text.face === face}
            onChoose={setFace}
          >
            <b className="cut-face" data-face={face}>
              {FACE_WORDS[face]}
            </b>
          </ClipChoice>
        ))}
      </ClipRow>
      <ClipRow name="Colour and animation">
        {COLORS.map((color) => (
          <Color
            key={color}
            color={color}
            isChosen={text.color === color}
            onChoose={setColor}
          />
        ))}
        <Entrances clips={clips} text={text} />
      </ClipRow>
    </>
  );
};

/** The words that are selected: what they say, and how. */
export const WordsPanel: FC<EditProps> = ({ clips, edit }) => {
  const id = useEditor(({ selected }) =>
    selected?.type === "text" ? selected.id : -1,
  );
  const text = edit.texts.find((one) => one.id === id);
  const write = useCallback(
    ({ currentTarget: { value } }: ChangeEvent<HTMLInputElement>) =>
      changeText(clips, id, { words: value }, `words ${id}`),
    [clips, id],
  );
  if (!text) return null;

  return (
    <>
      <input
        type="text"
        className="cut-words"
        aria-label="Text"
        value={text.words}
        maxLength={TEXT_LETTERS}
        placeholder="Write something"
        autoComplete="off"
        enterKeyHint="done"
        onChange={write}
      />
      <Looks clips={clips} text={text} />
    </>
  );
};
