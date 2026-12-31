import {
  type ChangeEvent,
  type CSSProperties,
  type FC,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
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
import { ClipKey } from "./ClipKey";
import { ClipMenu, type MenuGroup } from "./ClipMenu";
import { changeText, type EditProps, removeSelected } from "./editing";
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

/** Letters written in a style, which stand for it. */
const Face: FC<{
  face: TextFace;
  isChosen: boolean;
  onChoose: (face: TextFace) => void;
}> = ({ face, isChosen, onChoose }) => {
  const choose = useCallback(() => onChoose(face), [face, onChoose]);

  return (
    <button
      type="button"
      className="cut-face"
      title={FACE_WORDS[face]}
      aria-label={FACE_WORDS[face]}
      aria-pressed={isChosen}
      onMouseDown={keepFocus}
      onClick={choose}
    >
      <b data-face={face}>Aa</b>
    </button>
  );
};

/** How they come in. The one that is chosen is played. */
const Entrance: FC<LooksProps> = ({ clips, text }) => {
  const { id } = text;
  const groups = useMemo<readonly MenuGroup[]>(() => {
    const setEntrance = (entrance: TextEntrance): void => {
      const { edit } = useClip.getState();
      const span = edit && spanOf(edit, text);

      changeText(clips, id, { entrance });
      if (!span) return;

      // It is only seen as it comes
      clips.preview.goTo(span.from);
      useFlightReplay.setState({ isPlaying: true });
    };

    return [
      {
        name: "Animation",
        items: ENTRANCES.map((entrance) => ({
          key: entrance,
          words: ENTRANCE_WORDS[entrance],
          isChosen: text.entrance === entrance,
          onChoose: () => setEntrance(entrance),
        })),
      },
    ];
  }, [clips, id, text]);

  return (
    <ClipMenu name="Animation" groups={groups}>
      {ENTRANCE_WORDS[text.entrance]}
    </ClipMenu>
  );
};

/** How they are written, and in what colour. */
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
    <div className="cut-looks" role="group" aria-label="Style and colour">
      {FACES.map((face) => (
        <Face
          key={face}
          face={face}
          isChosen={text.face === face}
          onChoose={setFace}
        />
      ))}
      <hr />
      {COLORS.map((color) => (
        <Color
          key={color}
          color={color}
          isChosen={text.color === color}
          onChoose={setColor}
        />
      ))}
    </div>
  );
};

const beginWriting = (): void => useEditor.setState({ isWriting: true });
const endWriting = (): void => useEditor.setState({ isWriting: false });

/** The words that are selected: what they say, and how. */
export const WordsTray: FC<Pick<EditProps, "clips"> & { text: ClipText }> = ({
  clips,
  text,
}) => {
  const { id, words } = text;
  const isWriting = useEditor((state) => state.isWriting);
  const field = useRef<HTMLInputElement>(null);
  const write = useCallback(
    ({ currentTarget: { value } }: ChangeEvent<HTMLInputElement>) =>
      changeText(clips, id, { words: value }, `words ${id}`),
    [clips, id],
  );
  const remove = useCallback(() => removeSelected(clips), [clips]);

  // Before the frame is drawn, or a phone would not open its keyboard for it
  useLayoutEffect(() => {
    if (!isWriting || !field.current) return;

    field.current.focus({ preventScroll: true });
    // What is written there first is written over
    field.current.select();
  }, [isWriting, id]);

  return (
    <>
      <div className="cut-line">
        <input
          ref={field}
          type="text"
          className="cut-words"
          aria-label="Text"
          value={words}
          maxLength={TEXT_LETTERS}
          placeholder="Text"
          autoComplete="off"
          enterKeyHint="done"
          onFocus={beginWriting}
          onBlur={endWriting}
          onChange={write}
        />
        <Entrance clips={clips} text={text} />
        <ClipKey
          icon="remove"
          title="Delete this text (Backspace)"
          onPress={remove}
        />
      </div>
      <Looks clips={clips} text={text} />
    </>
  );
};
