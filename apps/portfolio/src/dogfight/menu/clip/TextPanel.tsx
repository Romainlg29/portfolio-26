import { type ChangeEvent, type FC, useCallback } from "react";
import {
  chooseStyle,
  type ClipSwitch,
  useClipStyle,
} from "../../clips/useClipStyle";
import { ClipChoice, ClipRow } from "./ClipRow";
import type { EditProps } from "./editing";

const TITLE_LETTERS = 40;

const SWITCHES: readonly { name: ClipSwitch; word: string; title: string }[] = [
  { name: "hasTitle", word: "Title", title: "Your title, as it begins" },
  { name: "hasKills", word: "Kills", title: "Who shot whom down" },
  { name: "hasAddress", word: "Website", title: "Where the game is" },
];

const PLACES = [
  { isAtTop: false, word: "Bottom" },
  { isAtTop: true, word: "Top" },
];

const place = (isAtTop: boolean): void => chooseStyle({ isAtTop });

/** What is written on it, if anything is. */
export const TextPanel: FC<EditProps> = ({ clips, edit }) => {
  const style = useClipStyle();
  const write = useCallback(
    ({ currentTarget: { value } }: ChangeEvent<HTMLInputElement>) => {
      // Who writes one wants it to be seen
      if (value !== "") chooseStyle({ hasTitle: true });
      clips.change({ ...edit, title: value });
    },
    [clips, edit],
  );
  const toggle = useCallback(
    (name: ClipSwitch) =>
      chooseStyle({ [name]: !useClipStyle.getState()[name] }),
    [],
  );

  return (
    <>
      <label className="cut-row">
        <span>Title</span>
        <input
          type="text"
          value={edit.title}
          maxLength={TITLE_LETTERS}
          placeholder="No title"
          autoComplete="off"
          enterKeyHint="done"
          onChange={write}
        />
      </label>
      <ClipRow name="Show">
        {SWITCHES.map(({ name, word, title }) => (
          <ClipChoice
            key={name}
            value={name}
            title={title}
            isChosen={style[name]}
            onChoose={toggle}
          >
            {word}
          </ClipChoice>
        ))}
      </ClipRow>
      <ClipRow name="Place">
        {PLACES.map(({ isAtTop, word }) => (
          <ClipChoice
            key={word}
            value={isAtTop}
            isChosen={style.isAtTop === isAtTop}
            onChoose={place}
          >
            {word}
          </ClipChoice>
        ))}
      </ClipRow>
    </>
  );
};
